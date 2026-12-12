import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { renderWithProviders } from "@/test/renderWithProviders";

const apiPost = vi.fn();
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return { ...actual, default: { ...actual.default, post: (...a: unknown[]) => apiPost(...a) } };
});

const { store } = await import("@/store");
const { ClientHoldControls, ClientHoldDialog, isClientHoldStatus } = await import(
  "@/components/admin/ClientHoldDialog"
);

const r = (ui: ReactElement) => renderWithProviders(<Provider store={store}>{ui}</Provider>);

beforeEach(() => apiPost.mockReset());

describe("isClientHoldStatus", () => {
  it("is true only for paused and blocked", () => {
    expect(isClientHoldStatus("paused")).toBe(true);
    expect(isClientHoldStatus("blocked")).toBe(true);
    for (const st of ["active", "prospect", "onboarding", "cancelled", "", null, undefined]) {
      expect(isClientHoldStatus(st)).toBe(false);
    }
  });
});

describe("ClientHoldControls", () => {
  it("offers Pause and Block for a working client", () => {
    r(<ClientHoldControls clientId={1} status="active" />);
    expect(screen.getByTestId("panel-pause-client")).toBeTruthy();
    expect(screen.getByTestId("panel-block-client")).toBeTruthy();
    expect(screen.queryByTestId("panel-resume-client")).toBeNull();
  });

  it("offers Block + Resume for a paused client", () => {
    r(<ClientHoldControls clientId={1} status="paused" />);
    expect(screen.getByTestId("panel-block-client")).toBeTruthy();
    expect(screen.getByTestId("panel-resume-client")).toBeTruthy();
    expect(screen.queryByTestId("panel-pause-client")).toBeNull();
  });

  it("offers only Resume for a blocked client", () => {
    r(<ClientHoldControls clientId={1} status="blocked" />);
    expect(screen.getByTestId("panel-resume-client")).toBeTruthy();
    expect(screen.queryByTestId("panel-block-client")).toBeNull();
    expect(screen.queryByTestId("panel-pause-client")).toBeNull();
  });

  it("disables holds for cancelled clients", () => {
    r(<ClientHoldControls clientId={1} status="cancelled" />);
    expect((screen.getByTestId("panel-block-client") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("panel-pause-client") as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens the reason dialog from Block", async () => {
    r(<ClientHoldControls clientId={1} status="active" />);
    fireEvent.click(screen.getByTestId("panel-block-client"));
    expect(await screen.findByTestId("panel-pause-reason")).toBeTruthy();
  });
});

describe("ClientHoldDialog", () => {
  it("names the client and requires a reason", async () => {
    r(
      <ClientHoldDialog clientId={7} clientName="Jane Doe" mode="blocked" onClose={() => {}} />,
    );
    expect(screen.getByTestId("hold-dialog-client-name").textContent).toBe("Jane Doe");
    fireEvent.click(screen.getByTestId("panel-confirm-pause"));
    await waitFor(() =>
      expect(screen.getByTestId("panel-pause-reason")).toBeTruthy(),
    );
    // Validation keeps the dialog open and sends nothing without a reason.
    expect(screen.getByTestId("panel-confirm-pause")).toBeTruthy();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("posts the block with its reason", async () => {
    apiPost.mockResolvedValue({ data: { ok: true, status: "blocked", admin_notes: "Blocked: test" } });
    const onClose = vi.fn();
    const onApplied = vi.fn();
    r(<ClientHoldDialog clientId={7} mode="blocked" onClose={onClose} onApplied={onApplied} />);
    fireEvent.change(screen.getByTestId("panel-pause-reason"), { target: { value: "Chargeback" } });
    fireEvent.click(screen.getByTestId("panel-confirm-pause"));
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith("blocked"));
    expect(apiPost).toHaveBeenCalledWith("/admin/clients/7/pause", {
      paused: true,
      reason: "Chargeback",
      hold_status: "blocked",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("stays closed without a client or mode", () => {
    r(<ClientHoldDialog clientId={null} mode="blocked" onClose={() => {}} />);
    expect(screen.queryByTestId("panel-pause-reason")).toBeNull();
  });
});
