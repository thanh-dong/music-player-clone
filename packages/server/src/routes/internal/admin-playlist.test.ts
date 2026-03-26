import { beforeEach, describe, expect, it, mock } from "bun:test";

// Mock modules with side effects BEFORE importing the route
mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
  playAudio: mock(async () => {}),
  pauseAudio: mock(() => null),
  resumeAudio: mock(async () => null),
  seekAudio: mock(async () => null),
  getActiveSourceUrl: mock(() => null),
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
  consumePrefetchedAutoAdvanceSource: mock(() => undefined),
}));

mock.module("../../lib/now-playing.js", () => ({
  checkNowPlaying: mock(async () => {}),
}));

// Stateful mock for slack-notify so getAppState/setAppState share the same state map
const appStateStore: Record<string, string> = {};
mock.module("../../lib/slack-notify.js", () => ({
  getAppState: mock((key: string) => appStateStore[key] ?? null),
  setAppState: mock((key: string, value: string) => {
    appStateStore[key] = value;
  }),
  postToMusic: mock(async () => {}),
  getDailySongLimit: mock(() => 3),
  getFlagThreshold: mock(() => 3),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastSongRemoved: mock(() => {}),
  broadcastQueueUpdated: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
  getRankedSongs: mock(() => []),
}));

// Import mocked functions for assertions AFTER mocks are registered
const { stopAudio } = await import("../../lib/stream-session.js");
const { checkNowPlaying } = await import("../../lib/now-playing.js");
const { setAppState } = await import("../../lib/slack-notify.js");

import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminPlaylistRoutes } from "./admin-playlist.js";

const { default: db } = await import("../../lib/db.js");
const { todayHCM } = await import("../../lib/time.js");

function createTestApp(): Hono<AdminEnv> {
  const app = new Hono<AdminEnv>();
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_ADMIN",
      display_name: "Admin",
      avatar_url: null,
      email: null,
      is_admin: true,
      avatar_style: null,
      avatar_seed: null,
    });
    c.set("body", await c.req.json().catch(() => ({})));
    await next();
  });
  app.route("/admin", adminPlaylistRoutes);
  return app;
}

function seedSong(): number {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    "U_ADMIN",
    "Admin",
  );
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
      "U_ADMIN",
      todayHCM(),
    ) as { id: number };
  return result.id;
}

describe("POST /admin/playlist/remove-song — now-playing interaction", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
    // Reset appStateStore between tests
    for (const key of Object.keys(appStateStore)) {
      delete appStateStore[key];
    }
    // Reset mock call counts
    (stopAudio as ReturnType<typeof mock>).mockClear?.();
    (checkNowPlaying as ReturnType<typeof mock>).mockClear?.();
    (setAppState as ReturnType<typeof mock>).mockClear?.();
  });

  it("stops audio and triggers auto-advance when removed song is now playing", async () => {
    const songId = seedSong();
    // Set now_playing_id to this song
    appStateStore.now_playing_id = String(songId);

    const res = await app.request("/admin/playlist/remove-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "test-session", song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
    expect(stopAudio).toHaveBeenCalledTimes(1);
    expect(setAppState).toHaveBeenCalledWith("now_playing_id", "");
    expect(checkNowPlaying).toHaveBeenCalledTimes(1);
  });

  it("does NOT stop audio when removed song is not the now-playing song", async () => {
    const songId = seedSong();
    // Set now_playing_id to a DIFFERENT song
    appStateStore.now_playing_id = "99999";

    const res = await app.request("/admin/playlist/remove-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "test-session", song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
    expect(stopAudio).not.toHaveBeenCalled();
    expect(checkNowPlaying).not.toHaveBeenCalled();
  });
});
