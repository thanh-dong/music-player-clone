import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "./AdminNav.js";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    className,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
  useRouterState: () => ({
    location: { pathname: "/admin/settings" },
  }),
}));

describe("AdminNav", () => {
  it("renders icons for every admin tab", () => {
    const { container } = render(<AdminNav />);

    expect(screen.getByRole("link", { name: /users/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /blacklist/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /flagged/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /features/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /voice bot/i })).toBeInTheDocument();
    expect(container.querySelectorAll("svg")).toHaveLength(6);
  });
});
