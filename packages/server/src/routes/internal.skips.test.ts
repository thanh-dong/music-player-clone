import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createSession(slackId: string, displayName: string): Promise<string> {
  const { default: db } = await import("../lib/db.js");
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
  const { default: db } = await import("../lib/db.js");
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

// ── POST /internal/skips/use ─────────────────────────────────────────

describe("POST /internal/skips/use", () => {
  let sessionId: string;
  let songId: number;

  beforeEach(async () => {
    const userId = `U-${crypto.randomUUID()}`;
    sessionId = await createSession(userId, "Skipper");
    songId = await seedSong(userId);
  });

  it("successfully uses a skip", async () => {
    const res = await post("/skips/use", { session_id: sessionId, song_id: songId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { skips_remaining: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.skips_remaining).toBe(0);
  });

  it("returns 409 for second skip in same week", async () => {
    await post("/skips/use", { session_id: sessionId, song_id: songId });

    const otherId = `U-${crypto.randomUUID()}`;
    await createSession(otherId, "Other");
    const otherSongId = await seedSong(otherId);

    // Re-use original user's session to attempt a second skip
    const res = await post("/skips/use", { session_id: sessionId, song_id: otherSongId });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toBe("Skip already used this week");
  });

  it("returns 400 for missing session_id", async () => {
    const res = await post("/skips/use", { song_id: songId });
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid song_id", async () => {
    const res = await post("/skips/use", { session_id: sessionId, song_id: -1 });
    expect(res.status).toBe(400);
  });

  it("returns 404 for non-existent song", async () => {
    const res = await post("/skips/use", { session_id: sessionId, song_id: 999999 });
    expect(res.status).toBe(404);
  });

  it("returns 401 for unauthenticated request", async () => {
    const res = await post("/skips/use", {
      session_id: "00000000-0000-0000-0000-000000000000",
      song_id: songId,
    });
    expect(res.status).toBe(401);
  });
});

// ── POST /internal/skips/status ──────────────────────────────────────

describe("POST /internal/skips/status", () => {
  let sessionId: string;
  let userId: string;

  beforeEach(async () => {
    userId = `U-${crypto.randomUUID()}`;
    sessionId = await createSession(userId, "StatusChecker");
  });

  it("returns used: false when no skip used this week", async () => {
    const res = await post("/skips/status", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { used: boolean; iso_week: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.used).toBe(false);
    expect(body.data.iso_week).toMatch(/^\d{4}-W\d{2}$/);
  });

  it("returns used: true with skip_song_id after a skip is used", async () => {
    const songId = await seedSong(userId);
    await post("/skips/use", { session_id: sessionId, song_id: songId });

    const res = await post("/skips/status", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { used: boolean; iso_week: string; skip_song_id: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.used).toBe(true);
    expect(body.data.skip_song_id).toBe(songId);
  });

  it("returns 401 for unauthenticated request", async () => {
    const res = await post("/skips/status", {
      session_id: "00000000-0000-0000-0000-000000000000",
    });
    expect(res.status).toBe(401);
  });
});

// ── Playlist ordering with skipped songs ─────────────────────────────

describe("playlist/today with skipped songs", () => {
  let sessionId: string;
  let userId: string;

  beforeEach(async () => {
    userId = `U-${crypto.randomUUID()}`;
    sessionId = await createSession(userId, "PlaylistUser");
  });

  it("skipped song appears after non-skipped songs", async () => {
    // Seed two songs
    const song1 = await seedSong(userId);
    const song2 = await seedSong(userId);

    // Skip song1
    await post("/skips/use", { session_id: sessionId, song_id: song1 });

    // Fetch playlist
    const res = await post("/playlist/today", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { songs: Array<{ id: number }> };
    };
    expect(body.success).toBe(true);
    expect(body.data.songs.length).toBeGreaterThanOrEqual(2);

    // Find positions of our songs
    const ids = body.data.songs.map((s) => s.id);
    const pos1 = ids.indexOf(song1);
    const pos2 = ids.indexOf(song2);
    expect(pos1).toBeGreaterThan(pos2);
  });
});
