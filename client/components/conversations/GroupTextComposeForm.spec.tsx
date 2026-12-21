import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { renderWithProviders } from "@/test/renderWithProviders";

const apiGet = vi.fn();
const apiPost = vi.fn();
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    default: { ...actual.default, get: (...a: unknown[]) => apiGet(...a), post: (...a: unknown[]) => apiPost(...a) },
  };
});

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const { store } = await import("@/store");
const { GroupTextComposeForm, groupChipFromTarget } = await import("@/components/conversations/GroupTextComposeForm");
const { addGroupMemberChip, toGroupE164 } = await import("@/lib/groupTexting");

const LINE = { id: 458746, e164: "+19496740714", friendly_name: null, owner_admin_id: 90001, owner_name: "Cesar Gomez", enabled: true, eligible: true, blocked_reason: null };

const render = (lines: unknown[]) => {
  apiGet.mockReset().mockResolvedValue({ data: { groups: [], lines } });
  return renderWithProviders(
    <Provider store={store}>
      <GroupTextComposeForm
        initialMembers={[
          { phone: "+13105550101", label: "Ana Garcia", kind: "client" },
          { phone: "+12135550102", label: "Luis Garcia", kind: "contact" },
        ]}
        initialBody="Hola"
        onCreated={() => undefined}
        onCancel={() => undefined}
      />
    </Provider>,
  );
};

beforeEach(() => {
  apiPost.mockReset();
});

describe("GroupTextComposeForm", () => {
  it("prefilled people become chips; someone who texted STOP is flagged and blocks starting", async () => {
    apiPost.mockImplementation((url: string) =>
      url === "/admin/group-texts/check-members"
        ? Promise.resolve({ data: { members: [
            { input: "+13105550101", e164: "+13105550101", valid: true, own_line: false, opted_out: false },
            { input: "+12135550102", e164: "+12135550102", valid: true, own_line: false, opted_out: true },
          ] } })
        : Promise.reject(new Error("unexpected")),
    );
    render([LINE]);
    await waitFor(() => expect(screen.getByText("Ana Garcia")).toBeTruthy());
    await waitFor(() => expect(document.body.textContent).toContain("Texted STOP"));
    const submit = screen.getByRole("button", { name: /start group/i }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Remove Luis Garcia"));
    await waitFor(() => expect(screen.queryByText("Luis Garcia")).toBeNull());
  });

  it("no line with group texting → explains why instead of the form", async () => {
    store.dispatch({ type: "groupTexts/fetchList/fulfilled", payload: { groups: [], lines: [] } });
    render([]);
    await waitFor(() => expect(document.body.textContent).toContain("Group texting isn't on for your line yet"));
    expect(screen.queryByRole("button", { name: /start group/i })).toBeNull();
  });

  it("chip helpers: E.164, no duplicates, people without a phone are reported", () => {
    expect(toGroupE164("(949) 555-0101")).toBe("+19495550101");
    expect(toGroupE164("800 555 0101")).toBeNull();
    const one = addGroupMemberChip([], { phone: "+19495550101", label: "A", kind: "phone" });
    expect(addGroupMemberChip(one, { phone: "9495550101", label: "A again", kind: "phone" })).toHaveLength(1);
    expect(groupChipFromTarget({ kind: "phone", phone: "+19495550101", label: "(949) 555-0101" })).toMatchObject({ phone: "+19495550101" });
    expect(
      groupChipFromTarget({ kind: "contact", contact: { id: 1, first_name: "Sin", last_name: "Tel", phone: null } as never }),
    ).toEqual({ noPhone: "Sin Tel" });
  });
});
