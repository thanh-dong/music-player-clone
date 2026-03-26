import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createAdminSession(slackId: string): Promise<string> {
  db.prepare(
    `INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 1)`,
  ).run(slackId, "Admin User");
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`).run(
    sessionId,
    slackId,
    expiresAt,
  );
  return sessionId;
}

async function createUser(slackId: string, displayName: string): Promise<void> {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    displayName,
  );
}

async function seedSuspendedSong(addedBy: string): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'suspended') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Suspended Song",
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

describe("Points: song suspension clawback", () => {
  let adminSession: string;
  let submitterId: string;
  let songId: number;

  beforeEach(async () => {
    const adminId = `UA-${crypto.randomUUID()}`;
    submitterId = `US-${crypto.randomUUID()}`;
    adminSession = await createAdminSession(adminId);
    await createUser(submitterId, "Submitter");

    // Give submitter 10 baseline points
    db.prepare(`UPDATE users SET points = 10 WHERE slack_id = ?1`).run(submitterId);

    songId = await seedSuspendedSong(submitterId);
  });

  it("deducts -5 from submitter when admin removes a suspended song", async () => {
    const before = getUserPoints(submitterId);

    const res = await post("/admin/flagged/resolve", {
      session_id: adminSession,
      song_id: songId,
      action: "remove",
    });
    expect(res.status).toBe(200);

    const after = getUserPoints(submitterId);
    expect(before - after).toBe(5);
  });

  it("does NOT deduct points when admin reinstates a song", async () => {
    const before = getUserPoints(submitterId);

    const res = await post("/admin/flagged/resolve", {
      session_id: adminSession,
      song_id: songId,
      action: "reinstate",
    });
    expect(res.status).toBe(200);

    const after = getUserPoints(submitterId);
    expect(after).toBe(before); // no change
  });
});
