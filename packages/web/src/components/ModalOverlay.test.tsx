import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ModalOverlay } from "./ModalOverlay.js";

describe("ModalOverlay", () => {
  it("renders children", () => {
    render(
      <ModalOverlay onClose={() => {}}>
        <p>Modal content</p>
      </ModalOverlay>,
    );
    expect(screen.getByText("Modal content")).toBeInTheDocument();
  });

  it("has role dialog with aria-modal", () => {
    render(
      <ModalOverlay onClose={() => {}}>
        <p>Content</p>
      </ModalOverlay>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("sets aria-label when label prop is provided", () => {
    render(
      <ModalOverlay onClose={() => {}} label="Confirm action">
        <p>Content</p>
      </ModalOverlay>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-label", "Confirm action");
  });

  it("calls onClose on backdrop click", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalOverlay onClose={onClose}>
        <p>Content</p>
      </ModalOverlay>,
    );

    // Click the backdrop (the dialog element itself)
    await user.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not call onClose when clicking modal content", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalOverlay onClose={onClose}>
        <p>Content</p>
      </ModalOverlay>,
    );

    await user.click(screen.getByText("Content"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("calls onClose on Escape key", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalOverlay onClose={onClose}>
        <p>Content</p>
      </ModalOverlay>,
    );

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("traps focus inside the modal — focus does not escape to outside buttons", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <>
        <button type="button">Before</button>
        <ModalOverlay onClose={onClose}>
          <button type="button">First</button>
          <button type="button">Second</button>
        </ModalOverlay>
        <button type="button">After</button>
      </>,
    );

    // Focus a button inside the modal and tab multiple times
    screen.getByText("First").focus();
    await user.tab();
    await user.tab();
    await user.tab();

    // Focus must never escape outside the modal
    expect(screen.getByText("Before")).not.toHaveFocus();
    expect(screen.getByText("After")).not.toHaveFocus();
  });

  it("does not expose focus outside the modal on shift+tab", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <>
        <button type="button">Outside</button>
        <ModalOverlay onClose={onClose}>
          <button type="button">Inside</button>
        </ModalOverlay>
      </>,
    );

    screen.getByText("Inside").focus();
    await user.tab({ shift: true });
    // Focus must NOT move to Outside button
    expect(screen.getByText("Outside")).not.toHaveFocus();
  });
});
