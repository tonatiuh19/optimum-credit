import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ClientBlockBadges, hasClientBlock } from "@/components/admin/ClientBlockBadges";

describe("ClientBlockBadges", () => {
  it("shows one badge per CRC reason plus the stalled badge", () => {
    render(
      <ClientBlockBadges
        status={{
          crc_blocks: [
            { id: 1, reason: "invalid_login", blocked_at: "2026-12-02", source: "import", note: null },
            { id: 2, reason: "billing_lapsed", blocked_at: "2026-12-02", source: "import", note: null },
          ],
          stalled_days: 41,
        }}
      />,
    );
    const box = screen.getByTestId("client-block-badges");
    expect(box.textContent).toContain("Invalid login");
    expect(box.textContent).toContain("Billing lapsed");
    expect(box.textContent).toContain("Stalled 41d");
  });

  it("renders nothing when the client is fine", () => {
    const { container } = render(<ClientBlockBadges status={{ crc_blocks: [], stalled_days: null }} />);
    expect(container.innerHTML).toBe("");
    expect(hasClientBlock(undefined)).toBe(false);
  });
});
