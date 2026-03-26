import { describe, expect, it } from "bun:test";

describe("point_events table", () => {
  it("exists and has the correct columns", async () => {
    const { default: db } = await import("./db.js");

    const userId = `U_TEST_SCHEMA-${crypto.randomUUID()}`;

    // Insert a prerequisite user row to satisfy the FK constraint
    db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
      userId,
      "Test Schema User",
    );

    // Insert a row and verify it round-trips
    db.prepare(`INSERT INTO point_events (user_id, delta, reason) VALUES (?1, ?2, ?3)`).run(
      userId,
      5,
      "song_submitted",
    );

    const row = db
      .prepare(
        `SELECT user_id, delta, reason, ref_id, created_at FROM point_events WHERE user_id = ?1`,
      )
      .get(userId) as {
      user_id: string;
      delta: number;
      reason: string;
      ref_id: string | null;
      created_at: string;
    } | null;

    expect(row).not.toBeNull();
    expect(row?.delta).toBe(5);
    expect(row?.reason).toBe("song_submitted");
    expect(row?.ref_id).toBeNull();
    expect(row?.created_at).toBeTruthy();
  });
});
