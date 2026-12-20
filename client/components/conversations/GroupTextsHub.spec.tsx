import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { Provider } from "react-redux";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { GroupTextDetail, GroupTextSummary } from "@shared/api";

const apiGet = vi.fn();
const apiPost = vi.fn();
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      get: (...a: unknown[]) => apiGet(...a),
      post: (...a: unknown[]) => apiPost(...a),
    },
  };
});

const { store } = await import("@/store");
const { createGroupText } = await import("@/store/slices/groupTextsSlice");
const { GroupTextsHub } = await import("@/components/conversations/GroupTextsHub");
const { groupPhonesFromText, isUsMobileForGroup, formatUsPhone } = await import("@/lib/groupTexting");

const group: GroupTextSummary = {
  id: 77,
  name: "Garcia family",
  ofg_number_id: 458746,
  line_e164: "+19496740714",
  line_owner_name: "Cesar Gomez",
  line_enabled: true,
  status: "open",
  origin: "phone",
  parent_conversation_id: null,
  last_message_at: "2026-12-20T10:00:00",
  last_message_preview: "hi team",
  unread_count: 2,
  members: [
    { id: 1, phone_e164: "+13105550101", display_name: "Ana Garcia", client_id: 5, contact_id: null, removed: false, removed_reason: null, opted_out: false },
    { id: 2, phone_e164: "+12135550102", display_name: null, client_id: null, contact_id: null, removed: false, removed_reason: null, opted_out: true },
  ],
};
const detail: GroupTextDetail = {
  group,
  messages: [
    { id: 9, direction: "inbound", body: "hi team", media_url: null, media_content_type: null, from_address: "+13105550101", provider_status: "received", sent_by_admin_id: null, sent_by_admin_name: null, created_at: "2026-12-20T10:00:00" },
  ],
};

beforeEach(() => {
  apiGet.mockReset().mockImplementation((url: string) =>
    Promise.resolve(url === "/admin/group-texts/77" ? { data: detail } : { data: { groups: [group], lines: [{ id: 458746, e164: "+19496740714", friendly_name: null, owner_admin_id: 90001, owner_name: "Cesar Gomez", enabled: true, eligible: true, blocked_reason: null }] } }),
  );
  apiPost.mockReset();
});

describe("GroupTextsHub", () => {
  it("lists groups with the Group badge, opens a thread, blocks sending when someone texted STOP", async () => {
    renderWithProviders(
      <Provider store={store}>
        <GroupTextsHub onExit={() => undefined} />
      </Provider>,
    );
    await waitFor(() => expect(screen.getByText("Garcia family")).toBeTruthy());
    expect(screen.getAllByText("Group").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Garcia family"));
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith("/admin/group-texts/77"));
    await waitFor(() => expect(document.body.textContent).toContain("texted STOP"));
    expect(document.body.textContent).toContain("Ana Garcia");
  });

  it("create posts the confirmed payload", async () => {
    apiPost.mockResolvedValue({ data: { ...detail, group: { ...group, id: 78 } } });
    await store.dispatch(createGroupText({ ofg_number_id: 458746, phones: ["3105550101", "2135550102"], body: "Hi", name: null, members_know_each_other: true }));
    expect(apiPost).toHaveBeenCalledWith("/admin/group-texts", expect.objectContaining({ members_know_each_other: true }));
    expect(store.getState().groupTexts.activeId).toBe(78);
  });

  it("phone helpers match the server rules", () => {
    expect(groupPhonesFromText("949 555 0101, 3105550102\n")).toEqual(["949 555 0101", "3105550102"]);
    expect(isUsMobileForGroup("(949) 555-0101")).toBe(true);
    expect(isUsMobileForGroup("800-555-0101")).toBe(false);
    expect(formatUsPhone("+19496740714")).toBe("(949) 674-0714");
  });
});
