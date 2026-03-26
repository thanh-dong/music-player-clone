import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Skeleton } from "./Skeleton.js";

describe("Skeleton", () => {
  it("renders with animate-pulse class", () => {
    const { container } = render(<Skeleton />);
    const el = container.firstElementChild;
    expect(el).toHaveClass("animate-pulse");
  });

  it("includes base classes", () => {
    const { container } = render(<Skeleton />);
    const el = container.firstElementChild;
    expect(el).toHaveClass("rounded-lg");
    expect(el).toHaveClass("bg-surface-elevated");
  });

  it("accepts additional className", () => {
    const { container } = render(<Skeleton className="h-10 w-40" />);
    const el = container.firstElementChild;
    expect(el).toHaveClass("h-10");
    expect(el).toHaveClass("w-40");
    expect(el).toHaveClass("animate-pulse");
  });
});
