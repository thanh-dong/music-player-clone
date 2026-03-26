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

async function seedSong(addedBy: string): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date)
       VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
    ) as { id: number };
  return result.id;
}

function getUserPoints(slackId: string): number {
  const row = db.prepare(`SELECT points FROM users WHERE slack_id = ?1`).get(slackId) as {
    points: number;
  } | null;
  return row?.points ?? 0;
}

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(body),
    }),
  );
}

describe("Points: vote toggle", () => {
  let voterSession: string;
  let songOwnerId: string;
  let songId: number;

  beforeEach(async () => {
    const voterId = `UV-${crypto.randomUUID()}`;
    songOwnerId = `UO-${crypto.randomUUID()}`;
    voterSession = await createSession(voterId, "Voter");
    await createSession(songOwnerId, "Owner"); // creates user record; session unused
    songId = await seedSong(songOwnerId);
  });

  it("awards +2 to song owner when a vote is cast", async () => {
    const before = getUserPoints(songOwnerId);

    const res = await post("/votes/toggle", { session_id: voterSession, song_id: songId });
    expect(res.status).toBe(200);

    const after = getUserPoints(songOwnerId);
    expect(after - before).toBe(2);

    // Verify the audit record was written
    const event = db
      .prepare(
        `SELECT delta, reason, ref_id FROM point_events
         WHERE user_id = ?1 AND reason = 'vote_received'
         ORDER BY id DESC LIMIT 1`,
      )
      .get(songOwnerId) as { delta: number; reason: string; ref_id: string } | null;
    expect(event).not.toBeNull();
    expect(event?.delta).toBe(2);
    expect(event?.ref_id).toBe(String(songId));
  });

  it("deducts -2 from song owner when vote is toggled off", async () => {
    // Seed baseline points before any HTTP interaction
    db.prepare(`UPDATE users SET points = 10 WHERE slack_id = ?1`).run(songOwnerId);

    await post("/votes/toggle", { session_id: voterSession, song_id: songId }); // +2 → 12
    const afterCast = getUserPoints(songOwnerId);

    await post("/votes/toggle", { session_id: voterSession, song_id: songId }); // -2 → 10
    const afterUncast = getUserPoints(songOwnerId);

    expect(afterCast - afterUncast).toBe(2);
  });
});
