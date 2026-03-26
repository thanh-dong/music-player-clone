import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar.js";

// Mock TanStack Router
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    ...props
  }: {
    children: React.ReactNode;
    to: string;
    [key: string]: unknown;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useRouterState: () => ({
    location: { pathname: "/" },
  }),
  useRouteContext: () => ({
    user: { slack_id: "U123", display_name: "Test User", is_admin: false, is_demo: false },
  }),
  useRouter: () => ({
    navigate: vi.fn(),
  }),
}));

// Mock auth
vi.mock("../lib/auth.js", () => ({
  logoutUser: vi.fn(),
}));

describe("Sidebar", () => {
  it("renders the brand name silentium.fm", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.getByText("silentium.fm")).toBeInTheDocument();
  });

  it("renders Dashboard nav link", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });

  it("renders Leaderboard nav link", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.getByText("Leaderboard")).toBeInTheDocument();
  });

  it("renders Logout button", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Logout" })).toBeInTheDocument();
  });

  it("does not show admin-only links for non-admin users", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
  });

  it("renders main navigation landmark", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
  });

  it("has close button with correct aria-label", () => {
    render(<Sidebar open={true} onClose={() => {}} />);
    expect(screen.getByLabelText("Close navigation menu")).toBeInTheDocument();
  });
});
