// packages/server/src/routes/internal.achievements.test.ts
import { beforeEach, describe, expect, it } from "bun:test";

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

function seedUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

function seedSong(addedBy: string, genre: string | null = null): number {
  const { todayHCM } = require("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, genre)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
      genre,
    ) as { id: number };
  return result.id;
}

describe("POST /internal/achievements/check", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
  });

  it("returns 400 with invalid trigger", async () => {
    const res = await post("/achievements/check", { trigger: "bad_trigger" });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 400 when song_submitted trigger missing user_id", async () => {
    const res = await post("/achievements/check", { trigger: "song_submitted" });
    expect(res.status).toBe(400);
  });

  it("awards early_bird on song_submitted trigger", async () => {
    // Clear all songs for today so userId is guaranteed to be first
    const { todayHCM } = require("../lib/time.js") as { todayHCM: () => string };
    const today = todayHCM();
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      today,
    );
    db.prepare(`DELETE FROM flags WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      today,
    );
    db.prepare(`DELETE FROM skips WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      today,
    );
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(today);
    seedSong(userId);
    const res = await post("/achievements/check", {
      trigger: "song_submitted",
      user_id: userId,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { awarded: Array<{ type: string }> };
    };
    expect(body.success).toBe(true);
    expect(body.data.awarded.some((a) => a.type === "early_bird")).toBe(true);
  });

  it("runs daily_reset trigger without error", async () => {
    const res = await post("/achievements/check", { trigger: "daily_reset" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { awarded: unknown[] } };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.awarded)).toBe(true);
  });

  it("runs weekly_reset trigger without error", async () => {
    const res = await post("/achievements/check", { trigger: "weekly_reset" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/achievements/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger: "daily_reset" }),
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("POST /internal/achievements/user", () => {
  it("returns achievements grouped by type with count", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "early_bird",
    );
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "early_bird",
    );
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "genre_master",
    );

    const res = await post("/achievements/user", { user_id: userId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { counts: Array<{ type: string; count: number }> };
    };
    expect(body.success).toBe(true);

    const counts = body.data.counts;
    const eb = counts.find((c) => c.type === "early_bird");
    expect(eb?.count).toBe(2);
    const gm = counts.find((c) => c.type === "genre_master");
    expect(gm?.count).toBe(1);
  });

  it("returns 400 if user_id missing", async () => {
    const res = await post("/achievements/user", {});
    expect(res.status).toBe(400);
  });
});
