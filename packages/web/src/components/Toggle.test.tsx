import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Toggle } from "./Toggle.js";

describe("Toggle", () => {
  it("renders with role switch", () => {
    render(<Toggle checked={false} onChange={() => {}} label="Test toggle" />);
    expect(screen.getByRole("switch")).toBeInTheDocument();
  });

  it("reflects checked=false state via aria-checked", () => {
    render(<Toggle checked={false} onChange={() => {}} label="Test toggle" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("reflects checked=true state via aria-checked", () => {
    render(<Toggle checked={true} onChange={() => {}} label="Test toggle" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("uses bg-green-accent when checked", () => {
    render(<Toggle checked={true} onChange={() => {}} label="Test toggle" />);
    expect(screen.getByRole("switch")).toHaveClass("bg-green-accent");
  });

  it("uses bg-toggle-inactive when unchecked", () => {
    render(<Toggle checked={false} onChange={() => {}} label="Test toggle" />);
    expect(screen.getByRole("switch")).toHaveClass("bg-toggle-inactive");
  });

  it("calls onChange on click", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} label="Test toggle" />);

    await user.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("does not call onChange when disabled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} label="Test toggle" disabled />);

    await user.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("sets aria-label from label prop", () => {
    render(<Toggle checked={false} onChange={() => {}} label="Enable feature" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-label", "Enable feature");
  });
});
