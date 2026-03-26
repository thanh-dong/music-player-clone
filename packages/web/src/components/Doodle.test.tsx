import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Doodle } from "./Doodle.js";

vi.mock("lottie-react", () => ({
  default: vi.fn(() => <div data-testid="lottie-mock" />),
}));

vi.mock("../hooks/useReducedMotion.js", () => ({
  useReducedMotion: vi.fn(() => false),
}));

describe("Doodle", () => {
  it("renders with default props", () => {
    const { container } = render(<Doodle name="coffee-sip" />);
    const el = container.querySelector("[aria-hidden='true']");
    expect(el).toBeInTheDocument();
  });

  it("applies custom size", () => {
    const { container } = render(<Doodle name="coffee-sip" size={200} />);
    const el = container.querySelector("[aria-hidden='true']");
    expect(el).toHaveStyle({ width: "200px", height: "200px" });
  });

  it("applies custom className", () => {
    const { container } = render(<Doodle name="coffee-sip" className="my-class" />);
    const el = container.querySelector("[aria-hidden='true']");
    expect(el).toHaveClass("my-class");
  });
});
