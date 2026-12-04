import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DestructiveConfirmDialog } from "@/components/admin/DestructiveConfirmDialog";

describe("DestructiveConfirmDialog", () => {
  const setup = () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <DestructiveConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Overwrite rounds for 12 clients?"
        description="Their current round will be replaced."
        consequences={["Board stage changes", "Dates are recalculated"]}
        confirmLabel="Yes, overwrite 12 clients"
        onConfirm={onConfirm}
      />,
    );
    return { onConfirm, onOpenChange };
  };

  it("warns it cannot be undone and lists what changes", () => {
    setup();
    const box = screen.getByTestId("destructive-confirm");
    expect(box.textContent).toContain("destructive change");
    expect(box.textContent).toContain("Dates are recalculated");
  });

  it("confirm stays disabled until 'I understand' is ticked", () => {
    const { onConfirm } = setup();
    const go = screen.getByTestId("destructive-confirm-go");
    expect(go).toBeDisabled();
    fireEvent.click(go);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("destructive-confirm-check"));
    expect(go).not.toBeDisabled();
    fireEvent.click(go);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cancel closes without confirming", () => {
    const { onConfirm, onOpenChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
