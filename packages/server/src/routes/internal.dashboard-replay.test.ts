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

function post(path: string, body: unknown = {}) {
  const sessionId = createTestSession();
  const payload =
    typeof body === "object" && body !== null ? { ...body, session_id: sessionId } : body;
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": SECRET,
      },
      body: JSON.stringify(payload),
    }),
  );
}

async function seedSong(status: string): Promise<void> {
  const { todayHCM } = await import("../lib/time.js");
  const userId = `U-${crypto.randomUUID()}`;
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    userId,
    "Test",
  );
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
  ).run(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Song", userId, todayHCM(), status);
}

describe("POST /internal/dashboard/stats — replay_count", () => {
  beforeEach(async () => {
    const { todayHCM } = await import("../lib/time.js");
    db.prepare(`DELETE FROM flags WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM skips WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(todayHCM());
  });

  it("returns replay_count=0 when active songs exist", async () => {
    await seedSong("active");
    await seedSong("active");
    await seedSong("played");

    const res = await post("/dashboard/stats");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { queue_length: number; replay_count: number };
    };
    expect(body.data.queue_length).toBe(2);
    expect(body.data.replay_count).toBe(0);
  });

  it("returns replay_count=0 when no active songs (replay_count always 0)", async () => {
    await seedSong("played");
    await seedSong("played");
    await seedSong("played");

    const res = await post("/dashboard/stats");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { queue_length: number; replay_count: number };
    };
    expect(body.data.queue_length).toBe(0);
    expect(body.data.replay_count).toBe(0);
  });
});
