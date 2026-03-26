import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FlagButton } from "./FlagButton.js";

// Mock sub-modals to simplify tests
vi.mock("./FlagModal.js", () => ({
  FlagModal: ({
    onConfirm,
    onCancel,
  }: {
    onConfirm: (reason?: string) => void;
    onCancel: () => void;
  }) => (
    <div data-testid="flag-modal">
      <button type="button" onClick={() => onConfirm("test reason")}>
        Confirm Flag
      </button>
      <button type="button" onClick={onCancel}>
        Cancel Flag
      </button>
    </div>
  ),
}));

vi.mock("./UnflagModal.js", () => ({
  UnflagModal: ({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) => (
    <div data-testid="unflag-modal">
      <button type="button" onClick={onConfirm}>
        Confirm Unflag
      </button>
      <button type="button" onClick={onCancel}>
        Cancel Unflag
      </button>
    </div>
  ),
}));

describe("FlagButton", () => {
  const baseProps = {
    songId: 1,
    isOwnSong: false,
    userFlagged: false,
    onFlag: vi.fn(),
    onUnflag: vi.fn(),
  };

  it("renders a button with flag aria-label", () => {
    render(<FlagButton {...baseProps} />);
    expect(screen.getByLabelText("Flag song as inappropriate")).toBeInTheDocument();
  });

  it("renders disabled button for own song", () => {
    render(<FlagButton {...baseProps} isOwnSong={true} />);
    const btn = screen.getByLabelText("Cannot flag your own song");
    expect(btn).toBeDisabled();
  });

  it("shows 'Remove flag' label when userFlagged is true", () => {
    render(<FlagButton {...baseProps} userFlagged={true} />);
    expect(screen.getByLabelText("Remove flag from song")).toBeInTheDocument();
  });

  it("opens FlagModal on click when not flagged", async () => {
    const user = userEvent.setup();
    render(<FlagButton {...baseProps} />);

    await user.click(screen.getByLabelText("Flag song as inappropriate"));
    expect(screen.getByTestId("flag-modal")).toBeInTheDocument();
  });

  it("opens UnflagModal on click when already flagged", async () => {
    const user = userEvent.setup();
    render(<FlagButton {...baseProps} userFlagged={true} />);

    await user.click(screen.getByLabelText("Remove flag from song"));
    expect(screen.getByTestId("unflag-modal")).toBeInTheDocument();
  });

  it("calls onFlag with reason when FlagModal confirms", async () => {
    const user = userEvent.setup();
    const onFlag = vi.fn();
    render(<FlagButton {...baseProps} onFlag={onFlag} />);

    await user.click(screen.getByLabelText("Flag song as inappropriate"));
    await user.click(screen.getByText("Confirm Flag"));

    expect(onFlag).toHaveBeenCalledWith(1, "test reason");
  });

  it("calls onUnflag when UnflagModal confirms", async () => {
    const user = userEvent.setup();
    const onUnflag = vi.fn();
    render(<FlagButton {...baseProps} userFlagged={true} onUnflag={onUnflag} />);

    await user.click(screen.getByLabelText("Remove flag from song"));
    await user.click(screen.getByText("Confirm Unflag"));

    expect(onUnflag).toHaveBeenCalledWith(1);
  });
});
