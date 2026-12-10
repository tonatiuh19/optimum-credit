/**
 * Bulk report upload — every scenario staff can hit, in the real dialog + real store, against a
 * fake server that applies the same round rules as /bulk/identify and the create route.
 * File names drive the fake server: "R3_Ana Lopez.pdf" (+ tags: "_INCOMPLETE", "_DUP", "_NOMATCH",
 * "_AMBIG", "_SLIP", "_FAILCREATE", "_FAILREAD", "_D2026-03-01" report date).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import type { BulkReportCandidate, BulkReportIdentifyResult } from "@shared/api";
import { renderWithProviders } from "@/test/renderWithProviders";

type FakeClient = { id: number; name: string; published: Set<number>; max: number; noCase?: boolean; lastDate?: string; stage?: number };
let clients: FakeClient[] = [];
let created: Array<{ client: number; round: number; reuse: string | null; staged: string | null; startingPoint: boolean; catchUp: string | null }> = [];
let staged: string[] = [];
let failOnce = new Set<string>();
let nextSession = 1000;

const tagOf = (name: string, tag: string) => name.includes(`_${tag}`);
const roundOf = (name: string) => Number(/^R(\d+)/.exec(name)?.[1] ?? 0);
const clientOf = (name: string) => clients.find((c) => name.includes(c.name));

function candidateFor(c: FakeClient, round: number, file: string): BulkReportCandidate {
  // Same rule as the server: a client the round import moved to Round 5+ with nothing published
  // has "next" = 5, but each round still needs the previous one published to compare with.
  const highest = c.published.size ? Math.max(...c.published) : 0;
  const next = c.stage && c.stage >= 5 ? Math.max(5, highest + 1) : highest + 1;
  const isPublished = c.published.has(round);
  const overMax = round > c.max;
  const notYet = !isPublished && !overMax && (round > next || (round > 1 && !c.published.has(round - 1)));
  const needsBefore = round === 1 && !isPublished;
  const code = overMax ? "over_max" : isPublished ? "already_published" : notYet ? "not_yet" : null;
  return {
    client_id: c.id, case_id: c.id * 10, name: c.name, score: 90, reasons: ["name_in_pdf", "name_in_file"], pipeline_stage: `round_${next}`,
    max_rounds: c.max, round_number: round, expected_round: next,
    prior_session_id: !code && round > 1 ? 500 + round - 1 : null, needs_before: needsBefore && !code, preferred_language: "en",
    compare_mode: "chain", prior_report_date: null, blocker: code ? `server text ${code}` : null, blocker_code: code as BulkReportCandidate["blocker_code"],
    open_draft_id: null, latest_report_date: c.lastDate ?? null, warnings: [],
  };
}

const apiPost = vi.fn(async (url: string, fd: FormData) => {
  if (url === "/admin/report-wizard/bulk/identify") {
    const file = fd.get("pdf") as File;
    const name = file.name;
    if (tagOf(name, "FAILREAD") && !failOnce.has(name)) {
      failOnce.add(name);
      throw { response: { data: { error: "Could not read this PDF" } } };
    }
    const forced = Number(fd.get("client_id") || 0);
    const roundOverride = Number(fd.get("round_number") || 0);
    const isBefore = /(^|_)(Before|ENROLL)(_|\.)/.test(name);
    const fc = clientOf(name);
    const nextOf = (c?: FakeClient) => (c ? (c.stage && c.stage >= 5 ? Math.max(5, (c.published.size ? Math.max(...c.published) : 0) + 1) : (c.published.size ? Math.max(...c.published) : 0) + 1) : 1);
    const round = roundOverride || (isBefore ? 1 : roundOf(name) || nextOf(fc));
    const date = /_D(\d{4}-\d{2}-\d{2})/.exec(name)?.[1] ?? `2026-${String(Math.min(round, 12)).padStart(2, "0")}-05`;
    let cands: BulkReportCandidate[] = [];
    let sure = true;
    const forcedClient = clients.find((c) => c.id === forced);
    if (forcedClient) {
      cands = forcedClient.noCase ? [] : [candidateFor(forcedClient, round, name)];
      sure = false;
    } else if (tagOf(name, "AMBIG")) {
      cands = clients.slice(0, 2).map((c) => candidateFor(c, round, name));
      sure = false;
    } else if (!tagOf(name, "NOMATCH")) {
      const c = clientOf(name);
      if (c) cands = [candidateFor(c, round, name)];
    }
    if (!cands.length) sure = false;
    const data: BulkReportIdentifyResult = {
      file: { name, sha256: name, byte_size: file.size, provider: "smartcredit", report_date: date, pages: 12, file_round: isBefore ? null : roundOf(name) || null, is_before: isBefore },
      complete: !tagOf(name, "INCOMPLETE"), incomplete_reason: tagOf(name, "INCOMPLETE") ? "saved early" : null,
      duplicate: tagOf(name, "DUP") ? { client_id: cands[0]?.client_id ?? null, client_name: cands[0]?.name ?? null, session_id: 9, round_number: round } : null,
      candidates: cands, sure, picked_client_missing: !!forcedClient?.noCase, possibly_incomplete: null, inactive_matches: [],
    };
    return { data };
  }
  if (/\/report-wizard\/stage-pdf$/.test(url)) {
    staged.push((fd.get("pdf") as File).name);
    return { data: { staged_id: 77 } };
  }
  if (/\/report-wizard\/sessions$/.test(url)) {
    const file = fd.get("after_pdf") as File;
    if (tagOf(file.name, "FAILCREATE") && !failOnce.has(file.name)) {
      failOnce.add(file.name);
      throw { response: { data: { error: "Reads failed" } } };
    }
    const caseId = Number(/cases\/(\d+)\//.exec(url)?.[1]);
    created.push({
      client: caseId / 10, round: Number(fd.get("round_number")), reuse: (fd.get("reuse_before_session_id") as string) ?? null,
      staged: (fd.get("staged_before_id") as string) ?? null, startingPoint: fd.get("starting_point") === "true", catchUp: (fd.get("catch_up_until") as string) ?? null,
    });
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
// Report wizard: Publish (marks the round published on the fake server) or close without publishing.
vi.mock("@/components/admin/OfgReportWizard", () => ({
  default: ({ caseId, suggestedRound, onPublished, onOpenChange }: { caseId: number; suggestedRound: number; onPublished: () => void; onOpenChange: (v: boolean) => void }) => (
    <div data-testid="wizard-stub">
      <span>wizard {caseId / 10}-R{suggestedRound}</span>
      <button
        type="button"
        onClick={() => {
          clients.find((c) => c.id === caseId / 10)!.published.add(suggestedRound);
          onPublished();
        }}
      >
        publish
      </button>
      <button type="button" onClick={() => onOpenChange(false)}>
        close-wizard
      </button>
    </div>
  ),
}));
// Client picker: a button per fake client.
vi.mock("@/components/ui/client-search-picker", () => ({
  ClientSearchPicker: ({ onChange }: { onChange: (c: { id: number }) => void }) => (
    <div>
      {clients.map((c) => (
        <button key={c.id} type="button" onClick={() => onChange({ id: c.id })}>
          pick-{c.name}
        </button>
      ))}
    </div>
  ),
}));

const { store } = await import("@/store");
const i18n = (await import("@/i18n")).default;
const { clearBulkReportRows } = await import("@/store/slices/reportBulkSlice");
const { BulkReportUploadDialog } = await import("@/components/admin/bulk-report/BulkReportUploadDialog");

const pdf = (name: string, size = 2000) => {
  const f = new File(["%PDF-1.4"], name, { type: "application/pdf" });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
function mount() {
  return renderWithProviders(
    <Provider store={store}>
      <BulkReportUploadDialog open onOpenChange={() => undefined} />
    </Provider>,
  );
}
async function drop(...names: Array<string | File>) {
  await act(async () => {
    fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: names.map((n) => (typeof n === "string" ? pdf(n) : n)) } });
  });
  await waitFor(() => expect(screen.queryAllByTestId("bulk-file-row").some((r) => r.getAttribute("data-state") === "reading")).toBe(false));
}
const rowStates = () => screen.getAllByTestId("bulk-file-row").map((r) => r.getAttribute("data-state"));
const rowOf = (file: string) => screen.getAllByTestId("bulk-file-row").find((r) => r.textContent?.includes(file))!;
const card = (name: string) => screen.getAllByTestId("bulk-client-card").find((c) => c.textContent?.includes(name))!;
const step = () => screen.getByTestId("bulk-stepper").getAttribute("data-step");
async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
}

beforeEach(() => {
  store.dispatch(clearBulkReportRows());
  clients = [
    { id: 1, name: "Ana Lopez", published: new Set([1, 2]), max: 5 },
    { id: 2, name: "Ben Ortiz", published: new Set(), max: 24 },
    { id: 3, name: "Cara Diaz", published: new Set([1, 2, 3, 4, 5]), max: 5, lastDate: "2026-09-05" },
    { id: 4, name: "Dan Ruiz", published: new Set([1]), max: 24, noCase: true },
    // Moved to Round 5 by the round import, nothing published in the CRM yet (Lecca, Dec 9).
    { id: 5, name: "Eva Diaz", published: new Set(), max: 24, stage: 5 },
  ];
  created = [];
  staged = [];
  failOnce = new Set();
  readsPending.clear();
  apiPost.mockClear();
});

describe("bulk upload scenarios", () => {
  it("S1 normal next round: confirm → create (Before = previous round) → review → publish", async () => {
    mount();
    expect(step()).toBe("1");
    await drop("R3_Ana Lopez.pdf");
    expect(rowStates()).toEqual(["to_confirm"]);
    expect(step()).toBe("2");
    // Confirming creates the draft right away (no Create button).
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(created).toEqual([{ client: 1, round: 3, reuse: "502", staged: null, startingPoint: false, catchUp: null }]));
    expect(step()).toBe("4");
    await click(screen.getByTestId("bulk-review-next"));
    await click(screen.getByText("publish"));
    await waitFor(() => expect(rowStates()).toEqual(["published"]));
    expect(screen.getByText(/waits for Approve & send/)).toBeInTheDocument();
  });

  it("S2 catch-up R1→R3 for a new client: one confirm, each next round created after publish, only the newest notifies", async () => {
    mount();
    await drop("R3_Ben Ortiz.pdf", "R1_Ben Ortiz.pdf", "R2_Ben Ortiz.pdf");
    expect(rowStates()).toEqual(["needs_before", "waiting_prior", "waiting_prior"]);
    await click(within(rowOf("R1_Ben")).getByTestId("bulk-report-starting-point"));
    await click(within(card("Ben Ortiz")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(created.map((c) => c.round)).toEqual([1]));
    expect(created[0]).toMatchObject({ startingPoint: true, catchUp: "3" });
    await click(screen.getByTestId("bulk-review-next"));
    await click(screen.getByText("publish"));
    await waitFor(() => expect(created.map((c) => c.round)).toEqual([1, 2]));
    expect(created[1]).toMatchObject({ reuse: "501", catchUp: "3" });
    // The queue opens Round 2 by itself.
    await waitFor(() => expect(screen.getByText("wizard 2-R2")).toBeInTheDocument());
    await click(screen.getByText("publish"));
    await waitFor(() => expect(created.map((c) => c.round)).toEqual([1, 2, 3]));
    expect(created[2]).toMatchObject({ reuse: "502", catchUp: null });
    await waitFor(() => expect(screen.getByText("wizard 2-R3")).toBeInTheDocument());
    await click(screen.getByText("publish"));
    await waitFor(() => expect(screen.getByTestId("bulk-review-progress")).toHaveTextContent("3 of 3 published"));
  });

  it("S3 Round 1 pair: enrollment (older) becomes the Before, staged first, then removed from the list", async () => {
    mount();
    await drop("R1_Ben Ortiz_D2026-01-10.pdf", "R1_Ben Ortiz_ENROLL_D2025-11-01.pdf");
    expect(rowStates()).toEqual(["paired_before", "to_confirm"]);
    await click(within(card("Ben Ortiz")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(staged).toEqual(["R1_Ben Ortiz_ENROLL_D2025-11-01.pdf"]);
    expect(created[0]).toMatchObject({ round: 1, staged: "77", reuse: null });
    await waitFor(() => expect(rowStates()).toEqual(["started"]));
  });

  it("S4 two Round 1 files with the same date cannot pair", async () => {
    mount();
    await drop("R1_Ben Ortiz_D2026-01-10.pdf", "R1_Ben Ortiz_X_D2026-01-10.pdf");
    expect(rowStates()).toEqual(["pair_unclear", "pair_unclear"]);
    expect(screen.queryByTestId("bulk-report-start")).not.toBeInTheDocument();
  });

  it("S5 no match → pick the client by search → it is matched (never 'sure')", async () => {
    mount();
    await drop("R3_Someone_NOMATCH.pdf");
    expect(screen.getByTestId("bulk-unassigned")).toBeInTheDocument();
    expect(rowStates()).toEqual(["needs_client"]);
    await click(screen.getByText("pick-Ana Lopez"));
    await waitFor(() => expect(rowStates()).toEqual(["to_confirm"]));
    // Picked by hand: "Confirm all sure matches" must not include it.
    expect(screen.queryByTestId("bulk-report-confirm-all")).not.toBeInTheDocument();
  });

  it("S6 two possible clients → suggestion chips → pick one", async () => {
    mount();
    await drop("R3_Ana Lopez_AMBIG.pdf");
    expect(rowStates()).toEqual(["needs_client"]);
    await click(screen.getByRole("button", { name: /Ana Lopez · R3/ }));
    await waitFor(() => expect(rowStates()).toEqual(["to_confirm"]));
  });

  it("S7 picking a client without an active case says so", async () => {
    mount();
    await drop("R2_Someone_NOMATCH.pdf");
    await click(screen.getByText("pick-Dan Ruiz"));
    await waitFor(() => expect(screen.getByText(/no active case/)).toBeInTheDocument());
  });

  it("S8 incomplete PDF is blocked with the re-save instruction", async () => {
    mount();
    await drop("R3_Ana Lopez_INCOMPLETE.pdf");
    expect(rowStates()).toEqual(["incomplete"]);
    expect(screen.getByText(/saved before every account loaded/)).toBeInTheDocument();
    expect(screen.queryByTestId("bulk-client-confirm-all")).not.toBeInTheDocument();
  });

  it("S9 duplicate file needs its own confirm (not in 'Confirm all sure matches')", async () => {
    mount();
    await drop("R3_Ana Lopez_DUP.pdf", "R1_Ben Ortiz.pdf");
    expect(rowStates()).toContain("duplicate");
    // "Confirm all sure matches" leaves the duplicate out…
    expect(screen.queryByTestId("bulk-report-confirm-all")).not.toBeInTheDocument();
    // …its own Confirm is a deliberate choice, and creates the draft.
    await click(within(rowOf("Ana Lopez_DUP")).getByTestId("bulk-report-confirm"));
    await waitFor(() => expect(created.map((c) => c.round)).toEqual([3]));
  });

  it("S10 already published: naming slip offers 'Use Round N' only for a newer report", async () => {
    mount();
    await drop("R5_Cara Diaz_D2026-11-20.pdf", "R4_Cara Diaz_D2026-04-05.pdf");
    // Cara's case allows 5 rounds and has all 5: next is 6 → over the limit, nothing to offer.
    expect(within(rowOf("R5_Cara")).queryByTestId("bulk-report-use-round")).not.toBeInTheDocument();
    clients[0].lastDate = "2026-02-05";
    await drop("R2_Ana Lopez_D2026-03-20.pdf", "R1_Ana Lopez_D2025-12-01.pdf");
    // R2 file is newer than Ana's latest report → "Use Round 3"; R1 (older) → nothing.
    expect(within(rowOf("R2_Ana")).getByTestId("bulk-report-use-round")).toHaveTextContent("Use Round 3");
    expect(within(rowOf("R1_Ana")).queryByTestId("bulk-report-use-round")).not.toBeInTheDocument();
    await click(within(rowOf("R2_Ana")).getByTestId("bulk-report-use-round"));
    await waitFor(() => expect(rowOf("R2_Ana").getAttribute("data-state")).toBe("to_confirm"));
  });

  it("S11 hole in a catch-up names the missing round; only the first starts", async () => {
    mount();
    await drop("R3_Ana Lopez.pdf", "R5_Ana Lopez.pdf");
    expect(rowStates()).toEqual(["to_confirm", "blocked"]);
    expect(screen.getByText(/Round 4 is missing from this upload/)).toBeInTheDocument();
    const t = screen.getByTestId("bulk-timeline");
    expect(within(t).getByText("R4").getAttribute("data-status")).toBe("missing");
  });

  it("S12 round above the case limit", async () => {
    mount();
    await drop("R7_Ana Lopez.pdf");
    expect(screen.getByText(/allows 5 rounds and this file is Round 7/)).toBeInTheDocument();
  });

  it("S13 same round twice for one client blocks both", async () => {
    mount();
    await drop("R3_Ana Lopez.pdf", "R3_Ana Lopez_COPY.pdf");
    expect(screen.getAllByText(/also Round 3 for this client/)).toHaveLength(2);
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    expect(screen.queryByTestId("bulk-report-start")).not.toBeInTheDocument();
  });

  it("S14 read failure → Try again works", async () => {
    mount();
    await drop("R3_Ana Lopez_FAILREAD.pdf");
    expect(rowStates()).toEqual(["read_failed"]);
    await click(screen.getByText("Try again"));
    await waitFor(() => expect(rowStates()).toEqual(["to_confirm"]));
  });

  it("S15 create failure → row says why; Try again then create works", async () => {
    mount();
    await drop("R3_Ana Lopez_FAILCREATE.pdf");
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(rowStates()).toEqual(["start_failed"]));
    expect(screen.getByText(/Reads failed/)).toBeInTheDocument();
    await click(screen.getByText("Try again"));
    // The confirmation is kept, so the draft is created again right away.
    await waitFor(() => expect(created).toHaveLength(1));
    await waitFor(() => expect(rowStates()).toEqual(["started"]));
  });

  it("S16 non-PDF, too big and repeated files are skipped with a reason", async () => {
    mount();
    await drop("R3_Ana Lopez.pdf");
    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), {
        target: { files: [new File(["x"], "notes.txt", { type: "text/plain" }), pdf("R2_Ben Ortiz.pdf", 5 * 1024 * 1024), pdf("R3_Ana Lopez.pdf")] },
      });
    });
    expect(screen.getAllByTestId("bulk-file-row")).toHaveLength(1);
  });

  it("S17 closing the wizard without publishing stops the queue; Review next resumes", async () => {
    mount();
    await drop("R3_Ana Lopez.pdf", "R1_Ben Ortiz.pdf");
    // "Use as starting point" is itself a confirmation of that file.
    await click(within(rowOf("R1_Ben")).getByTestId("bulk-report-starting-point"));
    expect(within(card("Ben Ortiz")).queryByTestId("bulk-client-confirm-all")).not.toBeInTheDocument();
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(created).toHaveLength(2));
    await click(screen.getByTestId("bulk-review-next"));
    expect(screen.getByText("wizard 1-R3")).toBeInTheDocument();
    await click(screen.getByText("close-wizard"));
    expect(screen.queryByTestId("wizard-stub")).not.toBeInTheDocument();
    await click(screen.getByTestId("bulk-review-next"));
    await click(screen.getByText("publish"));
    // Queue continues with the other client by itself.
    await waitFor(() => expect(screen.getByText("wizard 2-R1")).toBeInTheDocument());
  });

  it("S18 round published elsewhere → Re-check unlocks the waiting file (confirmation kept)", async () => {
    mount();
    await drop("R4_Ana Lopez.pdf");
    expect(rowStates()).toEqual(["blocked"]);
    clients[0].published.add(3); // published from the client panel
    await click(screen.getByTestId("bulk-report-recheck"));
    await waitFor(() => expect(rowStates()).toEqual(["to_confirm"]));
  });

  it("S19 drafts keep being created while staff confirm other clients (screen never locks)", async () => {
    mount();
    await drop("R3_Ana Lopez.pdf", "R1_Ben Ortiz.pdf");
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    // While Ana's draft is being created, Ben's card is still usable.
    await click(within(rowOf("R1_Ben")).getByTestId("bulk-report-starting-point"));
    await waitFor(() => expect(created.map((c) => c.client).sort()).toEqual([1, 2]));
    // Each draft only once, even though creation ran twice in parallel.
    expect(created).toHaveLength(2);
  });

  it("S20 mixed batch: problems first, review queue client by client", async () => {
    mount();
    await drop("R3_Ana Lopez.pdf", "R1_Ben Ortiz.pdf", "R7_Ana Lopez.pdf", "R2_X_NOMATCH.pdf");
    const cards = screen.getAllByTestId("bulk-client-card").map((c) => c.getAttribute("data-client"));
    expect(cards[0]).toBe("1"); // Ana has a problem (R7) → first
    expect(screen.getByTestId("bulk-unassigned")).toBeInTheDocument();
  });

  it("S21 leaving the screen and coming back keeps the batch and its files", async () => {
    const first = mount();
    await drop("R3_Ana Lopez.pdf");
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    first.unmount(); // e.g. Lika opens a client page
    mount();
    // The draft was created (and is not created twice after coming back).
    await waitFor(() => expect(created).toHaveLength(1));
    expect(rowStates()).toEqual(["started"]);
  });

  it("S22 whole screen in Spanish (no English leftovers in the guide and reasons)", async () => {
    await i18n.changeLanguage("es");
    try {
      mount();
      expect(screen.getByText("Quién y qué ronda")).toBeInTheDocument();
      expect(screen.getByText(/Desde aquí no se envía nada/)).toBeInTheDocument();
      await drop("R3_Ana Lopez.pdf", "R5_Ana Lopez.pdf");
      expect(screen.getByText(/Falta la Ronda 4 en esta carga/)).toBeInTheDocument();
      expect(screen.getByText("Revisar", { selector: "span" })).toBeInTheDocument();
      expect(screen.queryByText(/is missing from this upload/)).not.toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("S23 a draft whose accounts are still being read is 'Preparing' (not reviewable yet), with a slow note after 10 min", async () => {
    readsPending.add(String(nextSession)); // the next draft created
    mount();
    await drop("R3_Ana Lopez.pdf");
    await click(within(card("Ana Lopez")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(rowStates()).toEqual(["preparing"]));
    expect(screen.getByText(/taking longer to read \(12 min\)/)).toBeInTheDocument();
    expect(screen.queryByTestId("bulk-review-next")).not.toBeInTheDocument();
    expect(screen.queryByTestId("bulk-report-open-review")).not.toBeInTheDocument();
    readsPending.clear();
  });

  it("S24 at most 25 reports per batch; extra files are skipped with the reason", async () => {
    mount();
    expect(screen.getByText(/Up to 25 reports per batch/)).toBeInTheDocument();
    await drop(...Array.from({ length: 27 }, (_, i) => `R3_Person${i}_NOMATCH.pdf`));
    expect(screen.getAllByTestId("bulk-file-row")).toHaveLength(25);
    expect(screen.getByTestId("bulk-big-batch")).toBeInTheDocument();
  });

  it("S25 Lecca's case: client imported at Round 5 with nothing published — Before_ + R1_ + R2_ pair and chain", async () => {
    mount();
    await drop("Before_Eva Diaz_Ultra 4K 3B Report_D2026-05-05.pdf", "R1_Eva Diaz_Ultra 4K 3B Report_D2026-06-04.pdf", "R2_Eva Diaz_D2026-07-04.pdf");
    // The Before file is Round 1's Before (labelled "Before", not "R5"), R1 is ready, R2 waits for R1.
    expect(rowStates()).toEqual(["paired_before", "to_confirm", "waiting_prior"]);
    expect(within(rowOf("Before_Eva")).getByText("Before")).toBeInTheDocument();
    await click(within(card("Eva Diaz")).getByTestId("bulk-client-confirm-all"));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(staged).toEqual(["Before_Eva Diaz_Ultra 4K 3B Report_D2026-05-05.pdf"]);
    expect(created[0]).toMatchObject({ client: 5, round: 1, staged: "77", catchUp: "2" });
    await click(await screen.findByTestId("bulk-review-next"));
    await click(screen.getByText("publish"));
    await waitFor(() => expect(created.map((c) => c.round)).toEqual([1, 2]));
    expect(created[1]).toMatchObject({ round: 2, reuse: "501", catchUp: null });
  });

  it("S26 a file without a round in its name, older than R1, is used as the Before (safety net)", async () => {
    mount();
    await drop("Eva Diaz credit report_D2026-05-05.pdf", "R1_Eva Diaz_D2026-06-04.pdf");
    expect(rowStates()).toEqual(["paired_before", "to_confirm"]);
  });

  it("S27 a Before file alone asks for the Round 1 report", async () => {
    mount();
    await drop("Before_Eva Diaz_D2026-05-05.pdf");
    expect(rowStates()).toEqual(["lone_before"]);
    expect(screen.getByText(/Add this client's Round 1 report to the same upload/)).toBeInTheDocument();
  });

  it("S28 a Before file for a client whose Round 1 is published is not needed", async () => {
    mount();
    await drop("Before_Ana Lopez_D2025-11-05.pdf", "R3_Ana Lopez.pdf");
    expect(screen.getByText(/Round 1 is already published, so it isn't needed/)).toBeInTheDocument();
    // …and it doesn't disturb Ana's Round 3.
    expect(rowOf("R3_Ana").getAttribute("data-state")).toBe("to_confirm");
  });

  it("S29 a Before newer than Round 1 is flagged as a likely swap", async () => {
    mount();
    await drop("Before_Eva Diaz_D2026-08-05.pdf", "R1_Eva Diaz_D2026-06-04.pdf");
    expect(rowStates()).toEqual(["pair_unclear", "pair_unclear"]);
    expect(screen.getByText(/Before file is newer than the Round 1 report/)).toBeInTheDocument();
  });
});
