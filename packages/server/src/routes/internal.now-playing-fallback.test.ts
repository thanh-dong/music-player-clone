import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createUser(slackId: string): Promise<void> {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

async function seedSong(addedBy: string, status: string, voteCount = 0): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
      status,
    ) as { id: number };

  // Add votes
  for (let i = 0; i < voteCount; i++) {
    const voterId = `voter-${crypto.randomUUID()}`;
    db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
      voterId,
      "Voter",
    );
    db.prepare(`INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
      result.id,
      voterId,
    );
  }

  return result.id;
}

function createTestSession(): string {
  const sessUserId = `U_TEST_${crypto.randomUUID()}`;
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    sessUserId,
    "Test User",
  );
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    sessUserId,
    expiresAt,
  );
  return sessionId;
}

function post(path: string, body: unknown = {}, withSession = true) {
  const sessionId = withSession ? createTestSession() : null;
  const payload =
    withSession && typeof body === "object" && body !== null
      ? { ...body, session_id: sessionId }
      : body;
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

describe("POST /internal/playlist/now-playing fallback", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `NP-${crypto.randomUUID()}`;
    await createUser(userId);
    // Clean today's songs so each test starts from a known state
    const { todayHCM } = await import("../lib/time.js");
    db.prepare(`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE date = ?1)`).run(
      todayHCM(),
    );
    db.prepare(`DELETE FROM songs WHERE date = ?1`).run(todayHCM());
  });

  it("returns null when no songs exist today", async () => {
    const res = await post("/playlist/now-playing");

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown };
    expect(body.success).toBe(true);
    expect(body.data).toBeNull();
  });

  it("allows public now-playing endpoint without session_id", async () => {
    const res = await post("/playlist/now-playing-public", {}, false);

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown };
    expect(body.success).toBe(true);
  });

  it("returns up-next from public endpoint without session_id", async () => {
    await seedSong(userId, "active", 2);

    const res = await post("/playlist/up-next-public", {}, false);

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { id: number; title: string; youtube_id: string } | null;
    };
    expect(body.success).toBe(true);
    expect(body.data).not.toBeNull();
    expect(body.data?.id).toBeGreaterThan(0);
  });

  it("returns null when only played songs exist (no stream/processing)", async () => {
    const lowVotes = await seedSong(userId, "played", 1);
    const highVotes = await seedSong(userId, "played", 3);

    const res = await post("/playlist/now-playing");

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: null };
    expect(body.success).toBe(true);
    // No fallback to played songs — returns null when nothing is streaming
    expect(body.data).toBeNull();
    // suppress unused variable warnings
    void lowVotes;
    void highVotes;
  });

  it("returns null when active songs exist but nothing is streaming", async () => {
    const playedId = await seedSong(userId, "played", 5);
    const activeId = await seedSong(userId, "active", 1);

    const res = await post("/playlist/now-playing");

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: null };
    // No stream active, so returns null regardless of song status
    expect(body.data).toBeNull();
    void playedId;
    void activeId;
  });
});
