import { describe, expect, it } from "vitest";
import { formatDuration } from "./format.js";

describe("formatDuration", () => {
  it("returns '-:--' for null", () => {
    expect(formatDuration(null)).toBe("-:--");
  });

  it("returns '0:00' for 0", () => {
    expect(formatDuration(0)).toBe("0:00");
  });

  it("pads single-digit seconds", () => {
    expect(formatDuration(5)).toBe("0:05");
  });

  it("formats exact minutes", () => {
    expect(formatDuration(60)).toBe("1:00");
    expect(formatDuration(120)).toBe("2:00");
  });

  it("formats minutes and seconds", () => {
    expect(formatDuration(90)).toBe("1:30");
    expect(formatDuration(213)).toBe("3:33");
  });

  it("handles large values (over an hour)", () => {
    expect(formatDuration(3600)).toBe("60:00");
    expect(formatDuration(3661)).toBe("61:01");
  });
});
