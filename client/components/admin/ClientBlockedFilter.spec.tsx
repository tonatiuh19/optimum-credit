import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ClientBlockedFilter } from "@/components/admin/ClientBlockedFilter";
import { crcBlockFixSchema } from "@/components/admin/CrcBlockFixButton";
import { crcBlockSetSchema } from "@/components/admin/CrcBlockSetButton";

const counts = { total: 120, crc: 110, stalled: 64, reasons: { invalid_login: 22, monitoring_error: 41, billing_lapsed: 37, new_report: 3, missing_documents: 8 } };

describe("ClientBlockedFilter", () => {
  it("off: shows the Blocked count; clicking turns it on as 'any'", () => {
    const onChange = vi.fn();
    render(<ClientBlockedFilter value={null} onChange={onChange} counts={counts} />);
    expect(screen.getByRole("tab", { name: /Blocked/ }).textContent).toContain("120");
    fireEvent.click(screen.getByRole("tab", { name: /Blocked/ }));
    expect(onChange).toHaveBeenLastCalledWith("any");
  });

  it("on: reason chips with counts narrow the view; All clients turns it off", () => {
    const onChange = vi.fn();
    render(<ClientBlockedFilter value="any" onChange={onChange} counts={counts} />);
    fireEvent.click(screen.getByRole("button", { name: /Billing lapsed 37/ }));
    expect(onChange).toHaveBeenLastCalledWith("billing_lapsed");
    fireEvent.click(screen.getByRole("button", { name: /Stalled 35d\+ 64/ }));
    expect(onChange).toHaveBeenLastCalledWith("stalled");
    fireEvent.click(screen.getByRole("tab", { name: "All clients" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe("crcBlockFixSchema", () => {
  it("requires a short note, max 500", async () => {
    await expect(crcBlockFixSchema.isValid({ note: "  " })).resolves.toBe(false);
    await expect(crcBlockFixSchema.isValid({ note: "ok" })).resolves.toBe(false);
    await expect(crcBlockFixSchema.isValid({ note: "Login updated" })).resolves.toBe(true);
    await expect(crcBlockFixSchema.isValid({ note: "x".repeat(501) })).resolves.toBe(false);
  });
});

describe("crcBlockSetSchema", () => {
  it("requires a valid reason; note optional up to 500", async () => {
    await expect(crcBlockSetSchema.isValid({ reason: "", note: "" })).resolves.toBe(false);
    await expect(crcBlockSetSchema.isValid({ reason: "bogus", note: "" })).resolves.toBe(false);
    await expect(crcBlockSetSchema.isValid({ reason: "billing_lapsed", note: "" })).resolves.toBe(true);
    await expect(crcBlockSetSchema.isValid({ reason: "billing_lapsed", note: "x".repeat(501) })).resolves.toBe(false);
  });
});
