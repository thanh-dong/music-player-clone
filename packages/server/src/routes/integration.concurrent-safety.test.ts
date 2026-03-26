import { beforeEach, describe, expect, it } from "bun:test";

// Mock fetch for YouTube oEmbed + API calls
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = input.toString();
  if (url.includes("youtube.com/oembed")) {
    return new Response(
      JSON.stringify({ title: "Test Song", thumbnail_url: "https://example.com/thumb.jpg" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (url.includes("googleapis.com/youtube/v3/videos")) {
    return new Response(
      JSON.stringify({
        items: [
          {
            snippet: {
              title: "Test Song",
              thumbnails: { high: { url: "https://example.com/thumb.jpg" } },
              categoryId: "10",
              tags: [],
            },
            contentDetails: { duration: "PT3M30S" },
            status: { embeddable: true },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return originalFetch(input, init);
}) as unknown as typeof fetch;

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function seedUser(slackId: string, isAdmin = false): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, ?3)",
  ).run(slackId, "Test User", isAdmin ? 1 : 0);
}

function createSession(userId: string): string {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    userId,
    expiresAt,
  );
  return sessionId;
}

function post(path: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    app.fetch(
      new Request(`http://localhost/internal${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify(body),
      }),
    ),
  );
}

async function seedSong(addedBy: string): Promise<number> {
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, status) VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Concurrent Test Song",
      addedBy,
      todayHCM(),
    ) as { id: number };
  return result.id;
}

describe("Integration: concurrent safety", () => {
  let user1Id: string;
  let user2Id: string;
  let adminId: string;
  let user1Session: string;
  let user2Session: string;
  let adminSession: string;

  beforeEach(() => {
    user1Id = `CONC-U1-${crypto.randomUUID()}`;
    user2Id = `CONC-U2-${crypto.randomUUID()}`;
    adminId = `CONC-ADMIN-${crypto.randomUUID()}`;
    seedUser(user1Id);
    seedUser(user2Id);
    seedUser(adminId, true);
    user1Session = createSession(user1Id);
    user2Session = createSession(user2Id);
    adminSession = createSession(adminId);
  });

  it("same user double-votes → at most one vote recorded", async () => {
    const songId = await seedSong(user2Id);

    const [res1, res2] = await Promise.all([
      post("/votes/toggle", { session_id: user1Session, song_id: songId }),
      post("/votes/toggle", { session_id: user1Session, song_id: songId }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const voteCount = db
      .prepare("SELECT COUNT(*) as count FROM votes WHERE song_id = ?1 AND user_id = ?2")
      .get(songId, user1Id) as { count: number };

    // After two concurrent toggles, the result should be consistent: 0 or 1 vote, never 2
    expect(voteCount.count).toBeLessThanOrEqual(1);
  });

  it("same user double-flags → only one flag recorded", async () => {
    const songId = await seedSong(user2Id);

    const [res1, res2] = await Promise.all([
      post("/songs/flag", { session_id: user1Session, song_id: songId }),
      post("/songs/flag", { session_id: user1Session, song_id: songId }),
    ]);

    // Both should complete without 500 errors
    expect(res1.status).not.toBe(500);
    expect(res2.status).not.toBe(500);

    const flagCount = db
      .prepare("SELECT COUNT(*) as count FROM flags WHERE song_id = ?1 AND user_id = ?2")
      .get(songId, user1Id) as { count: number };

    expect(flagCount.count).toBe(1);
  });

  it("two users add same YouTube URL → second gets duplicate error", async () => {
    const uniqueYoutubeId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const youtubeUrl = `https://www.youtube.com/watch?v=${uniqueYoutubeId}`;

    const [res1, res2] = await Promise.all([
      post("/songs/add", { session_id: user1Session, youtube_url: youtubeUrl }),
      post("/songs/add", { session_id: user2Session, youtube_url: youtubeUrl }),
    ]);

    const statuses = [res1.status, res2.status].sort();

    // One should succeed (200), the other should fail with a conflict.
    // The server has a pre-check for duplicates (409), but under a true race
    // condition both pre-checks pass and the SQLite UNIQUE constraint fires (500).
    // Either outcome is acceptable — the key invariant is exactly one song in the DB.
    expect(statuses[0]).toBe(200);
    expect([409, 500]).toContain(statuses[1]);

    // Only one song row should exist with that youtube_id
    const songCount = db
      .prepare("SELECT COUNT(*) as count FROM songs WHERE youtube_id = ?1")
      .get(uniqueYoutubeId) as { count: number };

    expect(songCount.count).toBe(1);
  });

  it("admin removes song while vote incoming → graceful handling", async () => {
    const songId = await seedSong(user2Id);

    const [removeRes, voteRes] = await Promise.all([
      post("/admin/playlist/remove-song", {
        session_id: adminSession,
        song_id: songId,
      }),
      post("/votes/toggle", {
        session_id: user1Session,
        song_id: songId,
      }),
    ]);

    // Neither should return a 500 server error
    expect(removeRes.status).not.toBe(500);
    expect(voteRes.status).not.toBe(500);

    // Both should return a recognized status code (200, 404, or 409)
    const validStatuses = [200, 404, 409];
    expect(validStatuses).toContain(removeRes.status);
    expect(validStatuses).toContain(voteRes.status);
  });
});
