import { describe, expect, it } from "bun:test";
import { isoWeekHCM, todayHCM, yesterdayHCM } from "./time.js";

describe("todayHCM", () => {
  it("returns a YYYY-MM-DD string", () => {
    const result = todayHCM();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("returns a valid date", () => {
    const result = todayHCM();
    const parsed = new Date(result);
    expect(Number.isNaN(parsed.getTime())).toBe(false);
  });
});

describe("yesterdayHCM", () => {
  it("returns a YYYY-MM-DD string", () => {
    const result = yesterdayHCM();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("returns a valid date", () => {
    const result = yesterdayHCM();
    const parsed = new Date(result);
    expect(Number.isNaN(parsed.getTime())).toBe(false);
  });

  it("returns a date exactly 1 day before todayHCM()", () => {
    const today = new Date(`${todayHCM()}T00:00:00Z`);
    const yesterday = new Date(`${yesterdayHCM()}T00:00:00Z`);
    const diffMs = today.getTime() - yesterday.getTime();
    expect(diffMs).toBe(86_400_000);
  });
});

describe("isoWeekHCM", () => {
  it("returns a string matching YYYY-Www format", () => {
    const result = isoWeekHCM();
    expect(result).toMatch(/^\d{4}-W\d{2}$/);
  });

  it("returns a week number between 01 and 53", () => {
    const result = isoWeekHCM();
    const weekNum = Number.parseInt(result.slice(6), 10);
    expect(weekNum).toBeGreaterThanOrEqual(1);
    expect(weekNum).toBeLessThanOrEqual(53);
  });
});
