import { beforeEach, describe, expect, it } from "bun:test";
import {
  POINTS_SONG_PLAYED,
  POINTS_SONG_SUBMITTED,
  POINTS_VOTE_RECEIVED,
} from "@music-player/shared";

// Mock oEmbed so /songs/add can complete without a real network call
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

function seedUser(slackId: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, 0)",
  ).run(slackId, "Test User");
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

function getUserPoints(slackId: string): number {
  const row = db.prepare("SELECT points FROM users WHERE slack_id = ?1").get(slackId) as {
    points: number;
  } | null;
  return row?.points ?? 0;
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

describe("Integration: points and achievements", () => {
  let songOwnerId: string;
  let songOwnerSession: string;
  let voterId: string;
  let voterSession: string;

  beforeEach(() => {
    songOwnerId = `PTS-OWN-${crypto.randomUUID()}`;
    voterId = `PTS-VTR-${crypto.randomUUID()}`;
    seedUser(songOwnerId);
    seedUser(voterId);
    songOwnerSession = createSession(songOwnerId);
    voterSession = createSession(voterId);
  });

  it(`awards ${POINTS_SONG_SUBMITTED} points when a song is submitted`, async () => {
    const before = getUserPoints(songOwnerId);

    const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const res = await post("/songs/add", {
      session_id: songOwnerSession,
      youtube_url: `https://www.youtube.com/watch?v=${uniqueId}`,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);

    const after = getUserPoints(songOwnerId);
    expect(after - before).toBe(POINTS_SONG_SUBMITTED);

    // Verify audit trail
    const event = db
      .prepare(
        "SELECT delta, reason FROM point_events WHERE user_id = ?1 AND reason = 'song_submitted' ORDER BY id DESC LIMIT 1",
      )
      .get(songOwnerId) as { delta: number; reason: string } | null;
    expect(event).not.toBeNull();
    expect(event?.delta).toBe(POINTS_SONG_SUBMITTED);
  });

  it(`awards ${POINTS_VOTE_RECEIVED} points to song owner when voted`, async () => {
    // First add a song
    const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const addRes = await post("/songs/add", {
      session_id: songOwnerSession,
      youtube_url: `https://www.youtube.com/watch?v=${uniqueId}`,
    });
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      success: boolean;
      data: { id: number };
    };
    const songId = addBody.data.id;

    const beforeVote = getUserPoints(songOwnerId);

    // Voter votes for the song
    const voteRes = await post("/votes/toggle", {
      session_id: voterSession,
      song_id: songId,
    });
    expect(voteRes.status).toBe(200);

    const afterVote = getUserPoints(songOwnerId);
    expect(afterVote - beforeVote).toBe(POINTS_VOTE_RECEIVED);

    // Verify audit trail
    const event = db
      .prepare(
        "SELECT delta, reason, ref_id FROM point_events WHERE user_id = ?1 AND reason = 'vote_received' ORDER BY id DESC LIMIT 1",
      )
      .get(songOwnerId) as { delta: number; reason: string; ref_id: string } | null;
    expect(event).not.toBeNull();
    expect(event?.delta).toBe(POINTS_VOTE_RECEIVED);
    expect(event?.ref_id).toBe(String(songId));
  });

  it(`awards ${POINTS_SONG_PLAYED} points to song owner when marked played`, async () => {
    // Add a song
    const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const addRes = await post("/songs/add", {
      session_id: songOwnerSession,
      youtube_url: `https://www.youtube.com/watch?v=${uniqueId}`,
    });
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      success: boolean;
      data: { id: number };
    };
    const songId = addBody.data.id;

    const beforePlayed = getUserPoints(songOwnerId);

    // Mark the song as played
    const markRes = await post("/playlist/mark-played", { song_id: songId });
    expect(markRes.status).toBe(200);

    const afterPlayed = getUserPoints(songOwnerId);
    expect(afterPlayed - beforePlayed).toBe(POINTS_SONG_PLAYED);

    // Verify audit trail
    const event = db
      .prepare(
        "SELECT delta, reason, ref_id FROM point_events WHERE user_id = ?1 AND reason = 'song_played' ORDER BY id DESC LIMIT 1",
      )
      .get(songOwnerId) as { delta: number; reason: string; ref_id: string } | null;
    expect(event).not.toBeNull();
    expect(event?.delta).toBe(POINTS_SONG_PLAYED);
    expect(event?.ref_id).toBe(String(songId));
  });

  it("does not double-award song_played points on repeat mark-played", async () => {
    const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const addRes = await post("/songs/add", {
      session_id: songOwnerSession,
      youtube_url: `https://www.youtube.com/watch?v=${uniqueId}`,
    });
    const addBody = (await addRes.json()) as { success: boolean; data: { id: number } };
    const songId = addBody.data.id;

    // First mark-played
    await post("/playlist/mark-played", { song_id: songId });
    const afterFirst = getUserPoints(songOwnerId);

    // Second mark-played
    await post("/playlist/mark-played", { song_id: songId });
    const afterSecond = getUserPoints(songOwnerId);

    expect(afterSecond).toBe(afterFirst);
  });
});
