import { describe, expect, it } from "bun:test";
import {
  POINTS_SONG_PLAYED,
  POINTS_SONG_SUBMITTED,
  POINTS_VOTE_RECEIVED,
} from "@music-player/shared";

// Mock fetch for YouTube oEmbed + API calls (MUST be before app import)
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

function getUserPoints(slackId: string): number {
  const row = db.prepare("SELECT points FROM users WHERE slack_id = ?1").get(slackId) as {
    points: number;
  } | null;
  return row?.points ?? 0;
}

describe("Integration: full user journey", () => {
  it("completes the entire user journey from session creation through leaderboard", async () => {
    // ── Step 1: OAuth exchange → session creation ──────────────────────
    const user1Id = `JOURNEY-U1-${crypto.randomUUID()}`;
    const user2Id = `JOURNEY-U2-${crypto.randomUUID()}`;
    const user3Id = `JOURNEY-U3-${crypto.randomUUID()}`;

    seedUser(user1Id);
    seedUser(user2Id);
    seedUser(user3Id);

    const user1Session = createSession(user1Id);
    const user2Session = createSession(user2Id);
    const user3Session = createSession(user3Id);

    // ── Step 2: User1 adds a song → points awarded + auto-vote ────────
    const pointsBefore = getUserPoints(user1Id);

    const youtubeId1 = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const addRes = await post("/songs/add", {
      session_id: user1Session,
      youtube_url: `https://www.youtube.com/watch?v=${youtubeId1}`,
    });
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      success: boolean;
      data: { id: number; youtube_id: string };
    };
    expect(addBody.success).toBe(true);
    const song1Id = addBody.data.id;

    const pointsAfterAdd = getUserPoints(user1Id);
    expect(pointsAfterAdd - pointsBefore).toBe(POINTS_SONG_SUBMITTED);

    // ── Step 3: User2 votes → vote_count=2, owner gets POINTS_VOTE_RECEIVED ──
    // Clear now_playing so the vote isn't blocked by "cannot vote on now-playing song"
    db.prepare("DELETE FROM app_state WHERE key = 'now_playing_id'").run();

    const pointsBeforeVote = getUserPoints(user1Id);

    const voteRes = await post("/votes/toggle", {
      session_id: user2Session,
      song_id: song1Id,
    });
    expect(voteRes.status).toBe(200);
    const voteBody = (await voteRes.json()) as {
      success: boolean;
      data: { voted: boolean; vote_count: number };
    };
    expect(voteBody.success).toBe(true);
    expect(voteBody.data.voted).toBe(true);
    expect(voteBody.data.vote_count).toBe(2);

    const pointsAfterVote = getUserPoints(user1Id);
    expect(pointsAfterVote - pointsBeforeVote).toBe(POINTS_VOTE_RECEIVED);

    // ── Step 4: User3 adds competing song → playlist sorted by votes ──
    const youtubeId2 = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
    const addRes2 = await post("/songs/add", {
      session_id: user3Session,
      youtube_url: `https://www.youtube.com/watch?v=${youtubeId2}`,
    });
    expect(addRes2.status).toBe(200);
    const addBody2 = (await addRes2.json()) as {
      success: boolean;
      data: { id: number; youtube_id: string };
    };
    expect(addBody2.success).toBe(true);
    const song2Id = addBody2.data.id;

    const playlistRes = await post("/playlist/today", { session_id: user1Session });
    expect(playlistRes.status).toBe(200);
    const playlistBody = (await playlistRes.json()) as {
      success: boolean;
      data: { songs: Array<{ id: number; vote_count: number }> };
    };
    expect(playlistBody.success).toBe(true);

    const song1InPlaylist = playlistBody.data.songs.find((s) => s.id === song1Id);
    const song2InPlaylist = playlistBody.data.songs.find((s) => s.id === song2Id);
    expect(song1InPlaylist).toBeDefined();
    expect(song2InPlaylist).toBeDefined();

    // User1's song (2 votes) should be ranked above user3's song (1 auto-vote)
    const song1Index = playlistBody.data.songs.findIndex((s) => s.id === song1Id);
    const song2Index = playlistBody.data.songs.findIndex((s) => s.id === song2Id);
    expect(song1Index).toBeLessThan(song2Index);

    // ── Step 5: Mark user1's song played → POINTS_SONG_PLAYED, votes cleared, played=1 ──
    const pointsBeforePlayed = getUserPoints(user1Id);

    const markRes = await post("/playlist/mark-played", { song_id: song1Id });
    expect(markRes.status).toBe(200);
    const markBody = (await markRes.json()) as { success: boolean };
    expect(markBody.success).toBe(true);

    const pointsAfterPlayed = getUserPoints(user1Id);
    expect(pointsAfterPlayed - pointsBeforePlayed).toBe(POINTS_SONG_PLAYED);

    // Verify votes cleared
    const voteCountRow = db
      .prepare("SELECT COUNT(*) as count FROM votes WHERE song_id = ?1")
      .get(song1Id) as { count: number };
    expect(voteCountRow.count).toBe(0);

    // Verify song has played=1
    const songRow = db.prepare("SELECT played FROM songs WHERE id = ?1").get(song1Id) as {
      played: number;
    };
    expect(songRow.played).toBe(1);

    // ── Step 6: Achievement check ─────────────────────────────────────
    const achieveRes = await post("/achievements/check", {
      trigger: "song_submitted",
      user_id: user1Id,
    });
    expect(achieveRes.status).toBe(200);
    const achieveBody = (await achieveRes.json()) as { success: boolean };
    expect(achieveBody.success).toBe(true);

    // ── Step 7: Leaderboard reflects correct rankings ─────────────────
    const leaderboardRes = await post("/leaderboard/rankings", {
      session_id: user1Session,
      period: "all",
    });
    expect(leaderboardRes.status).toBe(200);
    const leaderboardBody = (await leaderboardRes.json()) as {
      success: boolean;
      data: Array<{ slack_id: string; points: number; rank: number }>;
    };
    expect(leaderboardBody.success).toBe(true);
    expect(Array.isArray(leaderboardBody.data)).toBe(true);

    const user1Ranking = leaderboardBody.data.find((r) => r.slack_id === user1Id);
    const user3Ranking = leaderboardBody.data.find((r) => r.slack_id === user3Id);
    expect(user1Ranking).toBeDefined();
    expect(user3Ranking).toBeDefined();

    // User1 earned POINTS_SONG_SUBMITTED + POINTS_VOTE_RECEIVED + POINTS_SONG_PLAYED
    // User3 earned POINTS_SONG_SUBMITTED only
    // So user1 should have highest points
    if (user1Ranking && user3Ranking) {
      expect(user1Ranking.points).toBeGreaterThan(user3Ranking.points);
    }
  });
});
