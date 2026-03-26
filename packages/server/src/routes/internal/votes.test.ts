import { beforeEach, describe, expect, it, mock } from "bun:test";

// Mock modules with side effects BEFORE importing the route.
// All static imports are hoisted in ESM, so we use mock.module() here
// and await import() below for anything that depends on these mocks.

mock.module("../../lib/stream-session.js", () => ({
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
}));

mock.module("../../lib/slack-notify.js", () => ({
  getAppState: mock(() => null),
  setAppState: mock(() => {}),
  postToMusic: mock(async () => {}),
  getDailySongLimit: mock(() => 3),
  getFlagThreshold: mock(() => 3),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
  broadcastVoiceAnnouncement: mock(() => {}),
  broadcastKaraokeDisabled: mock(() => {}),
  broadcastVideoReady: mock(() => {}),
  getRankedSongs: mock(() => []),
  scheduleDebouncedLeaderboardBroadcast: mock(() => {}),
}));

mock.module("../../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

// Mock authMiddleware so tests can set user/body directly without a session
mock.module("../../lib/middleware.js", () => ({
  authMiddleware: mock(async (_c: unknown, next: () => Promise<void>) => {
    await next();
  }),
  adminMiddleware: mock(async (_c: unknown, next: () => Promise<void>) => {
    await next();
  }),
}));

// Use dynamic imports AFTER mocks are registered so the mocked modules are used
const { getCurrentStreamInfo, getPausedStreamInfo } = await import("../../lib/stream-session.js");
const { getAppState } = await import("../../lib/slack-notify.js");
const { Hono } = await import("hono");
const { votesRoutes } = await import("./votes.js");
const { default: db } = await import("../../lib/db.js");
const { todayHCM } = await import("../../lib/time.js");

import type { AdminEnv } from "../../lib/middleware.js";

function createTestApp() {
  const app = new Hono<AdminEnv>();
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_VOTER",
      display_name: "Voter",
      avatar_url: null,
      email: null,
      is_admin: false,
      avatar_style: null,
      avatar_seed: null,
    });
    c.set("body", await c.req.json().catch(() => ({})));
    await next();
  });
  app.route("/votes", votesRoutes);
  return app;
}

function insertTestUser(slackId: string, displayName: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    displayName,
  );
}

function insertTestSong(overrides: { added_by?: string; youtube_id?: string } = {}): number {
  const youtubeId = overrides.youtube_id ?? `vid_${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_id, title, added_by, date, youtube_url, status)
       VALUES (?1, ?2, ?3, ?4, ?5, 'active') RETURNING id`,
    )
    .get(
      youtubeId,
      `Song ${youtubeId}`,
      overrides.added_by ?? "U_OWNER",
      todayHCM(),
      `https://youtube.com/watch?v=${youtubeId}`,
    ) as { id: number };
  return result.id;
}

beforeEach(() => {
  (getCurrentStreamInfo as ReturnType<typeof mock>).mockImplementation(() => null);
  (getPausedStreamInfo as ReturnType<typeof mock>).mockImplementation(() => null);
  (getAppState as ReturnType<typeof mock>).mockImplementation(() => null);
});

describe("POST /votes/toggle — now-playing gate", () => {
  it("returns 400 when song is currently streaming by youtube_id", async () => {
    insertTestUser("U_VOTER", "Voter");
    insertTestUser("U_OWNER", "Owner");
    const songId = insertTestSong({ youtube_id: "playing_vid" });

    (getCurrentStreamInfo as ReturnType<typeof mock>).mockImplementation(() => ({
      youtubeId: "playing_vid",
      startedAt: Date.now(),
    }));

    const app = createTestApp();
    const res = await app.request("/votes/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, vote_type: 1 }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toBe("Cannot vote on the currently playing song");
  });

  it("returns 400 when song is currently paused by youtube_id", async () => {
    insertTestUser("U_VOTER", "Voter");
    insertTestUser("U_OWNER", "Owner");
    const songId = insertTestSong({ youtube_id: "paused_vid" });

    (getPausedStreamInfo as ReturnType<typeof mock>).mockImplementation(() => ({
      youtubeId: "paused_vid",
      pausedAtSeconds: 42,
    }));

    const app = createTestApp();
    const res = await app.request("/votes/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, vote_type: 1 }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toBe("Cannot vote on the currently playing song");
  });

  it("returns 400 when song matches now_playing_id from app state", async () => {
    insertTestUser("U_VOTER", "Voter");
    insertTestUser("U_OWNER", "Owner");
    const songId = insertTestSong();

    (getAppState as ReturnType<typeof mock>).mockImplementation((key: string) =>
      key === "now_playing_id" ? String(songId) : null,
    );

    const app = createTestApp();
    const res = await app.request("/votes/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, vote_type: 1 }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toBe("Cannot vote on the currently playing song");
  });

  it("allows voting on a different song when another is playing", async () => {
    insertTestUser("U_VOTER", "Voter");
    insertTestUser("U_OWNER", "Owner");
    const _playingSongId = insertTestSong({ youtube_id: "playing_vid_2" });
    const otherSongId = insertTestSong({ youtube_id: "other_vid_2" });

    (getCurrentStreamInfo as ReturnType<typeof mock>).mockImplementation(() => ({
      youtubeId: "playing_vid_2",
      startedAt: Date.now(),
    }));

    const app = createTestApp();
    const res = await app.request("/votes/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: otherSongId, vote_type: 1 }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });

  it("allows voting when nothing is playing", async () => {
    insertTestUser("U_VOTER", "Voter");
    insertTestUser("U_OWNER", "Owner");
    const songId = insertTestSong();

    const app = createTestApp();
    const res = await app.request("/votes/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, vote_type: 1 }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });
});
