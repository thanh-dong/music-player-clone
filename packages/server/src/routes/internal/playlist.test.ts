import { beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
}));

mock.module("../../lib/now-playing.js", () => ({
  checkNowPlaying: mock(async () => {}),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  getRankedSongs: mock(() => []),
}));

mock.module("../../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { playlistRoutes } from "./playlist.js";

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
    await next();
  });
  app.route("/", playlistRoutes);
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

describe("POST /mark-played", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
  });

  it("marks a today song as played", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const songId = seedSongWithDate(today);

    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);

    const row = db.prepare("SELECT played FROM songs WHERE id = ?1").get(songId) as {
      played: number;
    };
    expect(row.played).toBe(1);
  });

  it("marks a yesterday fallback song as played (date constraint removed)", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);
    const songId = seedSongWithDate(yesterdayStr);

    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);

    const row = db.prepare("SELECT played FROM songs WHERE id = ?1").get(songId) as {
      played: number;
    };
    expect(row.played).toBe(1);
  });

  it("returns 404 for a non-existent song id", async () => {
    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: 999999 }),
    });

    expect(res.status).toBe(404);
  });

  it("returns 200 and marks played=1 on a second call (idempotent status update)", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const songId = seedSongWithDate(today);

    // First call
    await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    // Second call — should succeed without error
    const res = await app.request("/mark-played", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });
});
