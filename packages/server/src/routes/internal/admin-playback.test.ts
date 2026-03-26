import { beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
  isPlaybackBlocked: mock(() => false),
  playAudio: mock(async () => {}),
  pauseAudio: mock(() => null),
  resumeAudio: mock(async () => null),
  seekAudio: mock(async () => null),
  getActiveSourceUrl: mock(() => null),
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
}));

mock.module("../../lib/binary-manager.js", () => ({
  isPlaybackBlocked: mock(() => false),
}));

const appStateStore: Record<string, string> = {};
const disableKaraokeMock = mock(() => {});
const isKaraokeModeActiveMock = mock(() => false);

mock.module("../../lib/video-streaming.js", () => ({
  disableKaraoke: disableKaraokeMock,
  onSongChanged: mock(async () => {}),
}));

mock.module("../../lib/karaoke-state.js", () => ({
  isKaraokeModeActive: isKaraokeModeActiveMock,
}));

mock.module("../../lib/slack-notify.js", () => ({
  getAppState: mock((key: string) => appStateStore[key] ?? null),
  setAppState: mock((key: string, value: string) => {
    appStateStore[key] = value;
  }),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastAudioFinished: mock(() => {}),
  broadcastAudioPaused: mock(() => {}),
  broadcastAudioSeeked: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
  broadcastQueueUpdated: mock(() => {}),
  broadcastVoiceAnnouncement: mock(() => {}),
  getRankedSongs: mock(() => []),
}));

mock.module("../../lib/voice-bot.js", () => ({
  prepareAnnouncement: mock(async () => null),
}));

import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminPlaybackRoutes } from "./admin-playback.js";

const { default: db } = await import("../../lib/db.js");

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
  app.route("/", adminPlaybackRoutes);
  return app;
}

function seedSongWithDate(date: string): number {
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
    .get(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Test Song", "U_ADMIN", date) as {
    id: number;
  };
  return result.id;
}

describe("POST /playlist/play-song", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
    disableKaraokeMock.mockClear();
    isKaraokeModeActiveMock.mockReset();
    isKaraokeModeActiveMock.mockReturnValue(false);
    // Reset app state store between tests
    for (const key of Object.keys(appStateStore)) {
      delete appStateStore[key];
    }
  });

  it("plays a song from today's playlist", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const songId = seedSongWithDate(today);

    const res = await app.request("/playlist/play-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "sess-001", song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { id: number } };
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(songId);
  });

  it("plays a song from yesterday's fallback playlist (date constraint removed)", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const songId = seedSongWithDate(yesterdayStr);

    const res = await app.request("/playlist/play-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "sess-002", song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { id: number } };
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(songId);
  });

  it("returns 404 for a non-existent song id", async () => {
    const res = await app.request("/playlist/play-song", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "sess-003", song_id: 999999 }),
    });

    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });
});

describe("POST /playlist/stop", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
    disableKaraokeMock.mockClear();
    isKaraokeModeActiveMock.mockReset();
    isKaraokeModeActiveMock.mockReturnValue(false);
    for (const key of Object.keys(appStateStore)) {
      delete appStateStore[key];
    }
  });

  it("keeps karaoke mode active when stop is triggered (only toggle changes mode)", async () => {
    isKaraokeModeActiveMock.mockReturnValue(true);

    const res = await app.request("/playlist/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: crypto.randomUUID() }),
    });

    expect(res.status).toBe(200);
    expect(disableKaraokeMock).not.toHaveBeenCalled();
    expect(appStateStore.now_playing_id).toBe("");
  });
});
