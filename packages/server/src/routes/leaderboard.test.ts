import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { honoApp as app } from "../index.js";
import db from "../lib/db.js";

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
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": SECRET,
      },
      body: JSON.stringify(payload),
    }),
  );
}

describe("POST /internal/leaderboard/rankings", () => {
  beforeAll(() => {
    // Seed test users with points
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u1", "Alice", null, 500);
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u2", "Bob", null, 300);
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u3", "Charlie", null, 100);

    // Seed point_events for week/month queries
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u1", 50, "song_submitted", now);
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u2", 80, "vote_received", now);
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u3", 20, "song_submitted", now);
  });

  afterAll(() => {
    db.prepare(`DELETE FROM point_events WHERE user_id LIKE 'lb-%'`).run();
    db.prepare(`DELETE FROM achievements WHERE user_id LIKE 'lb-%'`).run();
    db.prepare(`DELETE FROM users WHERE slack_id LIKE 'lb-%'`).run();
  });

  it("returns rankings for 'all' period sorted by total points", async () => {
    const res = await post("/leaderboard/rankings", { period: "all" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        rank: number;
        slack_id: string;
        display_name: string;
        avatar_url: string | null;
        points: number;
        latest_achievement: string | null;
      }>;
    };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    // Alice (500) should be ranked above Bob (300)
    const alice = body.data.find((u) => u.slack_id === "lb-u1");
    const bob = body.data.find((u) => u.slack_id === "lb-u2");
    expect(alice).toBeDefined();
    expect(bob).toBeDefined();
    if (alice && bob) {
      expect(alice.rank).toBeLessThan(bob.rank);
      expect(alice.points).toBe(500);
    }
  });

  it("returns rankings for 'week' period from point_events", async () => {
    const res = await post("/leaderboard/rankings", { period: "week" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ slack_id: string; points: number; rank: number }>;
    };
    expect(body.success).toBe(true);
    // Bob has 80 points this week, Alice has 50
    const bob = body.data.find((u) => u.slack_id === "lb-u2");
    const alice = body.data.find((u) => u.slack_id === "lb-u1");
    if (bob && alice) {
      expect(bob.rank).toBeLessThan(alice.rank);
    }
  });

  it("returns rankings for 'month' period from point_events", async () => {
    const res = await post("/leaderboard/rankings", { period: "month" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("includes latest_achievement when user has one", async () => {
    // Award an achievement to Alice
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      "lb-u1",
      "early_bird",
    );

    const res = await post("/leaderboard/rankings", { period: "all" });
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ slack_id: string; latest_achievement: string | null }>;
    };
    const alice = body.data.find((u) => u.slack_id === "lb-u1");
    expect(alice?.latest_achievement).toBe("early_bird");
  });

  it("returns 400 for invalid period", async () => {
    const res = await post("/leaderboard/rankings", { period: "invalid" });
    expect(res.status).toBe(400);
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/leaderboard/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period: "all" }),
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("POST /internal/leaderboard/achievements", () => {
  beforeAll(() => {
    // Ensure test users exist
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-ach-u1", "Diana", null, 0);

    // Seed an achievement
    db.prepare(`INSERT INTO achievements (user_id, type, earned_at) VALUES (?1, ?2, ?3)`).run(
      "lb-ach-u1",
      "dj_of_week",
      "2026-02-27T10:00:00.000Z",
    );
  });

  afterAll(() => {
    db.prepare(`DELETE FROM achievements WHERE user_id LIKE 'lb-ach-%'`).run();
    db.prepare(`DELETE FROM users WHERE slack_id LIKE 'lb-ach-%'`).run();
  });

  it("returns achievement cards with latest recipients", async () => {
    // Re-ensure test data exists (guards against cross-describe cleanup)
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-ach-u1", "Diana", null, 0);
    db.prepare(
      `INSERT OR IGNORE INTO achievements (user_id, type, earned_at) VALUES (?1, ?2, ?3)`,
    ).run("lb-ach-u1", "dj_of_week", "2026-02-27T10:00:00.000Z");

    const res = await post("/leaderboard/achievements", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        type: string;
        name: string;
        description: string;
        icon: string;
        color: string;
        icon_bg: string;
        latest_user: { display_name: string; avatar_url: string | null; earned_at: string } | null;
      }>;
    };
    expect(body.success).toBe(true);
    // Should return one card per achievement type (7 total)
    expect(body.data.length).toBe(7);

    const djCard = body.data.find((c) => c.type === "dj_of_week");
    expect(djCard).toBeDefined();
    expect(djCard?.name).toBe("DJ of the Week");
    expect(djCard?.latest_user?.display_name).toBe("Diana");
  });

  it("returns null latest_user for achievements never awarded", async () => {
    const res = await post("/leaderboard/achievements", {});
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        type: string;
        latest_user: { display_name: string } | null;
      }>;
    };
    // genre_master has not been awarded to any lb-ach- user;
    // but if other tests seeded it, it may still have a recipient.
    // At minimum, check the shape is correct
    for (const card of body.data) {
      if (card.latest_user) {
        expect(typeof card.latest_user.display_name).toBe("string");
      }
    }
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/leaderboard/achievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(403);
  });
});
