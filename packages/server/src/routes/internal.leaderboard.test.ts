import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function createTestSession(): string {
  const userId = `U_TEST_${crypto.randomUUID()}`;
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    userId,
    "Test User",
  );
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    userId,
    expiresAt,
  );
  return sessionId;
}

function post(path: string, body: unknown) {
  const sessionId = createTestSession();
  const payload =
    typeof body === "object" && body !== null ? { ...body, session_id: sessionId } : body;
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(payload),
    }),
  );
}

function seedUser(slackId: string, points: number, streakDays: number): void {
  db.prepare(
    `INSERT OR REPLACE INTO users (slack_id, display_name, points, streak_days)
     VALUES (?1, ?2, ?3, ?4)`,
  ).run(slackId, `User ${slackId}`, points, streakDays);
}

describe("POST /internal/leaderboard/rankings — streak_days field", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, 999999, 7);
  });

  it("includes streak_days in each leaderboard entry", async () => {
    const res = await post("/leaderboard/rankings", { period: "all" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ slack_id: string; streak_days: number }>;
    };
    expect(body.success).toBe(true);
    const entry = body.data.find((e) => e.slack_id === userId);
    expect(entry).toBeDefined();
    expect(entry?.streak_days).toBe(7);
  });
});
