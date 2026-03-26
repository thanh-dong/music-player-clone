import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DemoBanner } from "./DemoBanner.js";

// Mock demo dependencies
vi.mock("../lib/demo.js", () => ({
  stopDemo: vi.fn(),
}));

vi.mock("../lib/guided-demo-context.js", () => ({
  useGuidedDemo: () => ({
    openPicker: vi.fn(),
  }),
}));

describe("DemoBanner", () => {
  it("renders demo mode text", () => {
    render(<DemoBanner />);
    expect(screen.getByText(/Demo Mode/)).toBeInTheDocument();
  });

  it("shows the sample data description", () => {
    render(<DemoBanner />);
    expect(screen.getByText(/You're using sample data/)).toBeInTheDocument();
  });

  it("renders Exit Demo button", () => {
    render(<DemoBanner />);
    expect(screen.getByText("Exit Demo")).toBeInTheDocument();
  });

  it("renders Guided Tour button", () => {
    render(<DemoBanner />);
    expect(screen.getByText("Guided Tour")).toBeInTheDocument();
  });
});
