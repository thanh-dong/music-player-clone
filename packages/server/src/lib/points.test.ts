import { beforeEach, describe, expect, it } from "bun:test";

async function createUser(slackId: string): Promise<void> {
  const { default: db } = await import("./db.js");
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

describe("awardPoints()", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `UP-${crypto.randomUUID()}`;
    await createUser(userId);
  });

  it("increments user points and logs a point_event", async () => {
    const { default: db } = await import("./db.js");
    const { awardPoints } = await import("./points.js");

    awardPoints(userId, 5, "song_submitted", "42");

    const user = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(userId) as {
      points: number;
    };
    expect(user.points).toBe(5);

    const event = db
      .prepare(`SELECT * FROM point_events WHERE user_id = ?1 ORDER BY id DESC LIMIT 1`)
      .get(userId) as { delta: number; reason: string; ref_id: string | null } | null;
    expect(event).not.toBeNull();
    expect(event?.delta).toBe(5);
    expect(event?.reason).toBe("song_submitted");
    expect(event?.ref_id).toBe("42");
  });

  it("decrements user points on negative delta", async () => {
    const { default: db } = await import("./db.js");
    const { awardPoints } = await import("./points.js");

    // Give 5 first, then deduct 5
    awardPoints(userId, 5, "song_submitted");
    awardPoints(userId, -5, "song_suspended_clawback");

    const user = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(userId) as {
      points: number;
    };
    expect(user.points).toBe(0);
  });

  it("clamps points at 0 (no negative totals)", async () => {
    const { default: db } = await import("./db.js");
    const { awardPoints } = await import("./points.js");

    awardPoints(userId, -5, "song_suspended_clawback");

    const user = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(userId) as {
      points: number;
    };
    expect(user.points).toBe(0);

    const event = db
      .prepare(`SELECT * FROM point_events WHERE user_id = ?1 ORDER BY id DESC LIMIT 1`)
      .get(userId) as { delta: number } | null;
    // User started at 0 points; actual delta applied is 0, not -5
    expect(event?.delta).toBe(0);
  });

  it("logs actual delta when clamping partially reduces points", async () => {
    const { default: db } = await import("./db.js");
    const { awardPoints } = await import("./points.js");

    // Give 3 points first
    awardPoints(userId, 3, "song_submitted");
    // Try to deduct 10, but only 3 can be deducted
    awardPoints(userId, -10, "song_suspended_clawback");

    const user = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(userId) as {
      points: number;
    };
    expect(user.points).toBe(0);

    const event = db
      .prepare(`SELECT * FROM point_events WHERE user_id = ?1 ORDER BY id DESC LIMIT 1`)
      .get(userId) as { delta: number } | null;
    // Actual delta is -3, not -10
    expect(event?.delta).toBe(-3);
  });

  it("does nothing if user_id does not exist", async () => {
    const { awardPoints } = await import("./points.js");
    // Should not throw
    expect(() => awardPoints("NON_EXISTENT_USER", 5, "song_submitted")).not.toThrow();
  });
});
