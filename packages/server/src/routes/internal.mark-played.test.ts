import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createSession(slackId: string, displayName: string): Promise<string> {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    displayName,
  );
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`).run(
    sessionId,
    slackId,
    expiresAt,
  );
  return sessionId;
}

async function seedSong(addedBy: string, voteCount = 0): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
    ) as { id: number };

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

function getUserPoints(slackId: string): number {
  const row = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(slackId) as {
    points: number;
  } | null;
  return row?.points ?? 0;
}

function getSongStatus(songId: number): string {
  const row = db.prepare(`SELECT status FROM songs WHERE id = ?1`).get(songId) as {
    status: string;
  } | null;
  return row?.status ?? "";
}

function getVoteCount(songId: number): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM votes WHERE song_id = ?1`).get(songId) as {
    count: number;
  };
  return row.count;
}

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": SECRET,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /internal/playlist/mark-played", () => {
  let userId: string;

  beforeEach(async () => {
    userId = `MP-${crypto.randomUUID()}`;
    await createSession(userId, "Test User");
  });

  it("keeps the song 'active' after mark-played", async () => {
    const songId = await seedSong(userId, 2);

    const res = await post("/playlist/mark-played", { song_id: songId });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
    expect(getSongStatus(songId)).toBe("active");
  });

  it("deletes votes for the song (resets vote_count to 0)", async () => {
    const songId = await seedSong(userId, 3);
    expect(getVoteCount(songId)).toBe(3);

    await post("/playlist/mark-played", { song_id: songId });

    expect(getVoteCount(songId)).toBe(0);
  });

  it("awards +10 points to the song submitter on first play", async () => {
    const songId = await seedSong(userId, 1);
    const before = getUserPoints(userId);

    await post("/playlist/mark-played", { song_id: songId });

    expect(getUserPoints(userId) - before).toBe(10);
  });

  it("is idempotent — calling twice does not double-award points", async () => {
    const songId = await seedSong(userId, 1);
    await post("/playlist/mark-played", { song_id: songId });
    const pointsAfterFirst = getUserPoints(userId);

    const res = await post("/playlist/mark-played", { song_id: songId });

    expect(res.status).toBe(200);
    expect(getUserPoints(userId)).toBe(pointsAfterFirst);
  });

  it("returns 404 when song does not exist", async () => {
    const res = await post("/playlist/mark-played", { song_id: 999999 });

    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/playlist/mark-played", {});

    expect(res.status).toBe(400);
  });
});
