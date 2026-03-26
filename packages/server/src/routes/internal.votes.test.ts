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

describe("POST /internal/votes/toggle", () => {
  let sessionA: string;
  let sessionB: string;
  let songId: number;

  beforeEach(async () => {
    const aliceId = `UA-${crypto.randomUUID()}`;
    const bobId = `UB-${crypto.randomUUID()}`;
    sessionA = await createSession(aliceId, "Alice");
    sessionB = await createSession(bobId, "Bob");
    songId = await seedSong(bobId); // Bob owns the song
  });

  it("casts a vote and returns voted=true with count 1", async () => {
    const res = await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { voted: boolean; vote_count: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.voted).toBe(true);
    expect(body.data.vote_count).toBe(1);
  });

  it("unvotes on second call and returns voted=false with count 0", async () => {
    await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    const res = await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { voted: boolean; vote_count: number };
    };
    expect(body.data.voted).toBe(false);
    expect(body.data.vote_count).toBe(0);
  });

  it("returns 403 when voting for own song", async () => {
    const res = await post("/votes/toggle", { session_id: sessionB, song_id: songId });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 401 for invalid session_id", async () => {
    const res = await post("/votes/toggle", { session_id: crypto.randomUUID(), song_id: songId });
    expect(res.status).toBe(401);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/votes/toggle", { session_id: sessionA });
    expect(res.status).toBe(400);
  });

  it("returns 404 when song does not exist", async () => {
    const res = await post("/votes/toggle", { session_id: sessionA, song_id: 999999 });
    expect(res.status).toBe(404);
  });
});

describe("POST /internal/votes/songs-today", () => {
  let sessionA: string;
  let songId1: number;
  let songId2: number;

  beforeEach(async () => {
    const aliceId = `UA2-${crypto.randomUUID()}`;
    const charlieId = `UC2-${crypto.randomUUID()}`;
    sessionA = await createSession(aliceId, "Alice2");
    await createSession(charlieId, "Charlie2");
    songId1 = await seedSong(charlieId);
    songId2 = await seedSong(charlieId);
    // Alice votes on song1
    await post("/votes/toggle", { session_id: sessionA, song_id: songId1 });
  });

  it("returns songs with vote_count and user_voted flags", async () => {
    const res = await post("/votes/songs-today", { session_id: sessionA, filter: "all" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ id: number; vote_count: number; user_voted: boolean; is_own_song: boolean }>;
    };
    expect(body.success).toBe(true);
    const song1 = body.data.find((s) => s.id === songId1);
    expect(song1?.vote_count).toBe(1);
    expect(song1?.user_voted).toBe(true);
    const song2 = body.data.find((s) => s.id === songId2);
    expect(song2?.vote_count).toBe(0);
    expect(song2?.user_voted).toBe(false);
  });

  it("returns 400 for an invalid filter value", async () => {
    const res = await post("/votes/songs-today", { session_id: sessionA, filter: "trending" });
    expect(res.status).toBe(400);
  });

  it("returns 401 for an invalid session", async () => {
    const res = await post("/votes/songs-today", {
      session_id: crypto.randomUUID(),
      filter: "hot",
    });
    expect(res.status).toBe(401);
  });
});

describe("POST /internal/votes/my-votes-today", () => {
  let sessionA: string;
  let songId: number;

  beforeEach(async () => {
    const aliceId = `UA3-${crypto.randomUUID()}`;
    const daveId = `UD3-${crypto.randomUUID()}`;
    sessionA = await createSession(aliceId, "Alice3");
    await createSession(daveId, "Dave3");
    songId = await seedSong(daveId);
    await post("/votes/toggle", { session_id: sessionA, song_id: songId });
  });

  it("returns count of votes cast today by current user", async () => {
    const res = await post("/votes/my-votes-today", { session_id: sessionA });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { count: number } };
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(1);
  });

  it("returns 0 after unvoting", async () => {
    await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    const res = await post("/votes/my-votes-today", { session_id: sessionA });
    const body = (await res.json()) as { success: boolean; data: { count: number } };
    expect(body.data.count).toBe(0);
  });
});
