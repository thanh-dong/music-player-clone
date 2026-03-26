import { describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");
const { isFeatureEnabled } = await import("./feature-flags.js");

describe("isFeatureEnabled", () => {
  it("returns true for lucky_skip (seeded enabled=1)", () => {
    expect(isFeatureEnabled("lucky_skip")).toBe(true);
  });

  it("returns true for unknown key (safe default)", () => {
    expect(isFeatureEnabled("nonexistent_flag")).toBe(true);
  });

  it("returns false when flag is disabled", () => {
    db.prepare("UPDATE feature_flags SET enabled = 0 WHERE key = ?1").run("lucky_skip");
    expect(isFeatureEnabled("lucky_skip")).toBe(false);
    // Restore
    db.prepare("UPDATE feature_flags SET enabled = 1 WHERE key = ?1").run("lucky_skip");
  });
});
