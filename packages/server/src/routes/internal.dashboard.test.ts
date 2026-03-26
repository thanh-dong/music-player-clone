import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(body),
    }),
  );
}

function seedUserWithStreak(slackId: string, streakDays: number): void {
  db.prepare(
    `INSERT OR REPLACE INTO users (slack_id, display_name, streak_days) VALUES (?1, ?2, ?3)`,
  ).run(slackId, "Test User", streakDays);
}

function seedSession(userId: string): string {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`).run(
    sessionId,
    userId,
    expiresAt,
  );
  return sessionId;
}

describe("POST /internal/dashboard/stats — user_streak_days", () => {
  it("returns user_streak_days=0 when user has no streak", async () => {
    const noStreakUserId = `U-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT OR REPLACE INTO users (slack_id, display_name, streak_days) VALUES (?1, ?2, ?3)`,
    ).run(noStreakUserId, "No Streak User", 0);
    const sessionId = seedSession(noStreakUserId);
    const res = await post("/dashboard/stats", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { user_streak_days: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.user_streak_days).toBe(0);
  });

  it("returns user_streak_days for authenticated user", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUserWithStreak(userId, 5);
    const sessionId = seedSession(userId);

    const res = await post("/dashboard/stats", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { user_streak_days: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.user_streak_days).toBe(5);
  });
});
